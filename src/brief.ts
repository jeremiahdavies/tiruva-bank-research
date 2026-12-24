import { BankFindError, confirmInstitution, numberValue, registryId } from "./bankfind.js";
import type { BankFindRow, Snapshot, Source } from "./bankfind.js";
import { financialFields, metricIds, metrics } from "./metrics.js";
import type { Basis, MetricId, Unit } from "./metrics.js";

type Value =
  | { readonly status: "available"; readonly value: number }
  | { readonly status: "missing" | "invalid" | "unverified" | "inapplicable"; readonly reason: string };

export type Fact = Value & {
  readonly id: string;
  readonly metric: MetricId;
  readonly certificate: string;
  readonly date: string;
  readonly basis: Basis;
  readonly unit: Unit;
  readonly source: Source;
  readonly inputs: Readonly<Record<string, unknown>>;
};

const ends = ["0331", "0630", "0930", "1231"];

function quarterIndex(date: unknown): number | undefined {
  if (typeof date !== "string" || !/^[1-9]\d{3}(0331|0630|0930|1231)$/.test(date)) return undefined;
  return Number(date.slice(0, 4)) * 4 + ends.indexOf(date.slice(4));
}

function quarterDate(index: number): string {
  return `${Math.floor(index / 4)}${ends[index % 4]}`;
}

function readNumber(row: BankFindRow, field: string): Value {
  const raw = row[field];
  const value = numberValue(raw);
  if (value !== undefined) return { status: "available", value };
  if (raw === undefined || raw === null) return { status: "missing", reason: `${field} not supplied` };
  return { status: "invalid", reason: `${field} is not a finite numeric value` };
}

function evaluate(row: BankFindRow, metric: MetricId): Value {
  const definition = metrics[metric];
  if (metric === "totalRiskBasedCapital") {
    if (row.CBLRIND === 1) return { status: "inapplicable", reason: "CBLR elected for this quarter" };
    if (row.CBLRIND !== 0) return { status: "unverified", reason: "CBLR election status unavailable or invalid" };
  }
  const primary = readNumber(row, definition.fields[0]);
  if (!definition.guard) return primary;

  const denominator = readNumber(row, definition.guard);
  if (denominator.status !== "available") {
    if (definition.kind === "FDIC ratio" && primary.status === "available") {
      return { status: "unverified", reason: denominator.reason };
    }
    return denominator;
  }
  if (denominator.value <= 0) {
    return { status: "invalid", reason: `${definition.guard} must be positive` };
  }
  if (primary.status !== "available" || definition.kind !== "share") return primary;
  const value = 100 * (primary.value / denominator.value);
  return Number.isFinite(value)
    ? { status: "available", value }
    : { status: "invalid", reason: "Share is not finite" };
}

export type Comparison = Value & {
  readonly metric: MetricId;
  readonly period: "YoY" | "QoQ";
  readonly unit: "%" | "pp";
  readonly date: string;
  readonly previousDate: string;
  readonly basis: Basis;
  readonly evidence: readonly string[];
};

export function compareFacts(current: Fact, previous: Fact, period: Comparison["period"]): Comparison {
  const relative = metrics[current.metric].unit !== "%";
  const base = { metric: current.metric, period, date: current.date, previousDate: previous.date,
    basis: current.basis, unit: relative ? "%" as const : "pp" as const };
  if (current.status !== "available") {
    return { ...base, status: current.status, reason: `Current quarter: ${current.reason}`, evidence: [] };
  }
  if (previous.status !== "available") {
    return { ...base, status: previous.status, reason: `Comparison quarter: ${previous.reason}`, evidence: [] };
  }
  const evidence = [current.id, previous.id];
  if (relative && previous.value <= 0) {
    return { ...base, status: "invalid", reason: "Growth comparison base must be positive", evidence };
  }
  const value = relative ? 100 * (current.value / previous.value - 1) : current.value - previous.value;
  return Number.isFinite(value)
    ? { ...base, status: "available", value, evidence }
    : { ...base, status: "invalid", reason: "Comparison is not finite", evidence };
}

type QuarterState = "reported" | "missing" | "conflict";
interface Quarter {
  readonly date: string;
  readonly state: QuarterState;
  readonly facts: ReadonlyMap<MetricId, Fact>;
  readonly cblr?: number;
  readonly occupancyResidual?: { readonly value: number; readonly evidence: readonly string[] };
}

function makeQuarter(
  date: string, certificate: string, source: Source, state: QuarterState, row?: BankFindRow,
): Quarter {
  const facts = new Map<MetricId, Fact>();
  for (const metric of metricIds) {
    const definition = metrics[metric];
    const value = row ? evaluate(row, metric)
      : { status: "missing" as const, reason: state === "conflict" ? "Conflicting filings for this quarter" : "Quarter not supplied" };
    facts.set(metric, {
      ...value, id: `${certificate}:${date}:${metric}`, metric, certificate, date, source,
      basis: definition.basis, unit: definition.unit,
      inputs: row ? Object.fromEntries(definition.fields.filter(field => Object.hasOwn(row, field))
        .map(field => [field, row[field]])) : {},
    });
  }
  const parent = facts.get("nonfarm");
  const owner = facts.get("ownerOccupied");
  const other = facts.get("otherNonfarm");
  const cblr = row?.CBLRIND;
  return { date, state, facts, ...(cblr === 0 || cblr === 1 ? { cblr } : {}),
    ...(parent?.status === "available" && owner?.status === "available" && other?.status === "available"
      ? { occupancyResidual: { value: parent.value - owner.value - other.value, evidence: [parent.id, owner.id, other.id] } }
      : {}),
  };
}

export function buildBrief(snapshot: Snapshot, requestedCertificate: string) {
  const institution = confirmInstitution(snapshot.institutions, requestedCertificate);
  const { financials } = snapshot;
  const notes: string[] = [];
  const rows = new Map<number, BankFindRow | null>();
  for (const row of financials.rows) {
    if (registryId(row.CERT) !== institution.certificate) {
      throw new BankFindError("response", "BankFind financial row failed the certificate match.");
    }
    const index = quarterIndex(row.REPDTE);
    if (index === undefined) {
      notes.push("Excluded a row with an invalid reporting date.");
      continue;
    }
    const previous = rows.get(index);
    if (previous === undefined) rows.set(index, row);
    else if (previous && financialFields.every(field => field === "CERT" || Object.is(previous[field], row[field]))) {
      notes.push(`Collapsed a duplicate ${quarterDate(index)} filing.`);
    } else rows.set(index, null);
  }
  const latest = Math.max(...rows.keys());
  const quarters: Quarter[] = [];
  if (Number.isFinite(latest)) {
    for (let index = latest - 4; index <= latest; index++) {
      const row = rows.get(index);
      quarters.push(makeQuarter(quarterDate(index), institution.certificate, financials.source,
        row ? "reported" : row === null ? "conflict" : "missing", row ?? undefined));
    }
  } else notes.push("No valid financial quarters available.");
  const comparisons: Comparison[] = [];
  const [priorYear, , , priorQuarter, current] = quarters;
  if (current && priorYear && priorQuarter) {
    for (const fact of current.facts.values()) {
      if (fact.unit !== "%" && !["assets", "deposits", "grossLoans"].includes(fact.metric)) continue;
      const yoy = priorYear.facts.get(fact.metric);
      const qoq = priorQuarter.facts.get(fact.metric);
      if (yoy) comparisons.push(compareFacts(fact, yoy, "YoY"));
      if (qoq && fact.basis !== "YTD" && fact.basis !== "annualized YTD") comparisons.push(compareFacts(fact, qoq, "QoQ"));
    }
  }
  return { institution, institutionSource: snapshot.institutions.source, financialSource: financials.source,
    synthetic: snapshot.synthetic === true, quarters, comparisons, notes };
}

export type Brief = ReturnType<typeof buildBrief>;
