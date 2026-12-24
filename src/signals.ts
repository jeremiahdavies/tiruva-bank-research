import { compareFacts } from "./brief.js";
import type { Brief, Comparison, Fact } from "./brief.js";
import { metrics } from "./metrics.js";
import type { Basis, MetricId } from "./metrics.js";
import { engagements, provisionalThresholds, ratioTopics, unresolvedRatios } from "./signal-config.js";
import type { Engagement, RatioMetric, SignalThresholds, Topic } from "./signal-config.js";

type Quarter = Brief["quarters"][number];
type Period = Comparison["period"];
type Pair = { period: Period; current: Quarter; previous: Quarter };
type Rule = "growth" | "ratio" | "funding" | "portfolio" | "loan-deposit-divergence" | "credit-divergence";
type AvailableFact = Extract<Fact, { status: "available" }>;

export interface Movement {
  readonly metric: MetricId;
  readonly previous: number;
  readonly current: number;
  readonly delta: number;
  readonly unit: "%" | "pp" | "USD thousands";
  readonly basis: Basis;
  readonly evidence: readonly string[];
}

export interface Check {
  readonly label: string;
  readonly actual: number;
  readonly threshold: number;
  readonly unit: "%" | "pp" | "USD thousands";
  readonly operator: "≥" | "<";
}

interface SignalKey {
  readonly rule: Rule;
  readonly metric: MetricId;
  readonly period: Period;
  readonly date: string;
  readonly previousDate: string;
}

export interface Signal extends SignalKey {
  readonly topic: Topic;
  readonly multiple: number;
  readonly movements: readonly Movement[];
  readonly checks: readonly Check[];
  readonly evidence: readonly string[];
}

export type Decision = SignalKey & (
  | { readonly status: "qualified"; readonly signal: Signal }
  | { readonly status: "below" | "withheld" | "unavailable"; readonly reason: string; readonly checks?: readonly Check[]; readonly evidence?: readonly string[] }
);

export interface Development {
  readonly topic: Topic;
  readonly lead: Signal;
  readonly related: readonly Signal[];
}

export const developmentLimit = 5;
const growthMetrics = ["assets", "deposits", "grossLoans"] as const;
const fundingMetrics = ["brokeredDeposits", "fhlbAdvances"] as const;
const portfolioMetrics = {
  constructionShare: "construction", multifamilyShare: "multifamily", nonfarmShare: "nonfarm",
  residentialShare: "residential", commercialIndustrialShare: "commercialIndustrial",
  consumerShare: "consumer", agricultureShare: "agriculture", farmlandShare: "farmland",
} as const satisfies Partial<Record<MetricId, MetricId>>;
type PortfolioMetric = keyof typeof portfolioMetrics;

function pairs(brief: Brief): Pair[] {
  const first = brief.quarters[0];
  const latest = brief.quarters.at(-1);
  if (!first || !latest || brief.quarters.length !== 5) return [];
  return [
    { period: "YoY", previous: first, current: latest },
    ...brief.quarters.slice(1).flatMap((current, i) => {
      const previous = brief.quarters[i];
      return previous ? [{ period: "QoQ" as const, previous, current }] : [];
    }),
  ];
}

function available(quarter: Quarter, metric: MetricId): AvailableFact | undefined {
  const fact = quarter.facts.get(metric);
  return fact?.status === "available" ? fact : undefined;
}

function missingReason(pair: Pair, metric: MetricId) {
  for (const quarter of [pair.current, pair.previous]) {
    const fact = quarter.facts.get(metric);
    if (!fact || fact.status !== "available") {
      return `${quarter.date} · ${fact?.reason ?? "Required fact unavailable"}`;
    }
  }
  return "Comparison inputs unavailable or invalid.";
}

function movement(pair: Pair, metric: MetricId, dollars = false): Movement | undefined {
  const before = available(pair.previous, metric);
  const after = available(pair.current, metric);
  if (!before || !after) return;
  const comparison = dollars ? undefined : compareFacts(after, before, pair.period);
  const delta = dollars ? after.value - before.value : comparison?.status === "available" ? comparison.value : NaN;
  if (!Number.isFinite(delta)) return;
  return {
    metric, previous: before.value, current: after.value, delta,
    unit: dollars ? "USD thousands" : before.unit === "%" ? "pp" : "%",
    basis: after.basis, evidence: [before.id, after.id],
  };
}

function key(pair: Pair, rule: Rule, metric: MetricId): SignalKey {
  return { rule, metric, period: pair.period, date: pair.current.date, previousDate: pair.previous.date };
}

function threshold(label: string, actual: number, minimum: number, unit: Check["unit"]): Check {
  return { label, actual, threshold: minimum, unit, operator: "≥" };
}

// Absorb floating-point subtraction noise at a boundary without rounding display values.
function passes(check: Check): boolean {
  const atLeast = check.actual >= check.threshold || check.threshold - check.actual <= 1e-12;
  return check.operator === "≥" ? atLeast : !atLeast;
}

function qualify(
  candidate: SignalKey, topic: Topic, movements: readonly Movement[], checks: readonly Check[],
  context: readonly Fact[] = [], rankingChecks = checks,
): Decision {
  const evidence = [...new Set([...movements.flatMap(change => change.evidence), ...context.map(fact => fact.id)])];
  if (checks.some(check => !passes(check))) {
    return { ...candidate, status: "below", reason: "The comparison did not meet every configured threshold.", checks, evidence };
  }
  const multiple = Math.min(...rankingChecks.map(check => check.actual / check.threshold));
  return { ...candidate, status: "qualified", signal: {
    ...candidate, topic, movements, checks, multiple, evidence,
  } };
}

function growth(pair: Pair, metric: typeof growthMetrics[number], t: SignalThresholds): Decision {
  const candidate = key(pair, "growth", metric);
  const change = movement(pair, metric);
  if (!change) return { ...candidate, status: "unavailable", reason: missingReason(pair, metric) };
  return qualify(candidate, "growth", [change], [threshold("Absolute growth", Math.abs(change.delta), t.growth[pair.period], "%")]);
}

function ratio(pair: Pair, metric: RatioMetric, t: SignalThresholds): Decision {
  const candidate = key(pair, "ratio", metric);
  if (unresolvedRatios.some(id => id === metric)) {
    return { ...candidate, status: "withheld", reason: "Ratio methodology is pending independent validation." };
  }
  const change = movement(pair, metric);
  if (!change) return { ...candidate, status: "unavailable", reason: missingReason(pair, metric) };
  const magnitude = threshold("Absolute ratio change", Math.abs(change.delta), t.ratios[metric], "pp");
  if (metric !== "allowanceCoverage") return qualify(candidate, ratioTopics[metric], [change], [magnitude]);

  const currentNoncurrent = available(pair.current, "noncurrentBalance");
  const priorNoncurrent = available(pair.previous, "noncurrentBalance");
  const currentLoans = available(pair.current, "grossLoans");
  const priorLoans = available(pair.previous, "grossLoans");
  if (!currentNoncurrent || !priorNoncurrent || !currentLoans || !priorLoans || currentLoans.value <= 0 || priorLoans.value <= 0) {
    return { ...candidate, status: "unavailable", reason: "Cannot verify noncurrent balances relative to gross loans." };
  }
  const guard = [
    threshold("Prior noncurrent balance / gross loans", 100 * priorNoncurrent.value / priorLoans.value, t.allowanceMinNoncurrentPercent, "%"),
    threshold("Current noncurrent balance / gross loans", 100 * currentNoncurrent.value / currentLoans.value, t.allowanceMinNoncurrentPercent, "%"),
    threshold("Smaller noncurrent dollar balance", Math.min(priorNoncurrent.value, currentNoncurrent.value), t.allowanceMinNoncurrentK, "USD thousands"),
  ];
  if (guard.some(check => !passes(check))) {
    return {
      ...candidate, status: "withheld", reason: "Noncurrent denominator below the configured coverage safeguard.", checks: [magnitude, ...guard],
      evidence: [...change.evidence, priorNoncurrent.id, currentNoncurrent.id, priorLoans.id, currentLoans.id],
    };
  }
  const allowance = movement(pair, "allowance", true);
  const balances = movement(pair, "noncurrentBalance", true);
  return qualify(candidate, "credit", [change, ...(balances ? [balances] : []), ...(allowance ? [allowance] : [])],
    [magnitude, ...guard], [currentLoans, priorLoans], [magnitude]);
}

function funding(pair: Pair, metric: typeof fundingMetrics[number], assets: AvailableFact | undefined, t: SignalThresholds): Decision {
  const candidate = key(pair, "funding", metric);
  const change = movement(pair, metric, true);
  if (!change) return { ...candidate, status: "unavailable", reason: missingReason(pair, metric) };
  if (!assets || assets.value <= 0) return { ...candidate, status: "unavailable", reason: "Latest assets must be positive and available." };
  if (Math.max(change.previous, change.current) <= 0) {
    return { ...candidate, status: "below", reason: "Neither endpoint has a positive funding balance." };
  }
  return qualify(candidate, "funding", [change], [
    threshold("Absolute balance change / latest assets", 100 * Math.abs(change.delta) / assets.value, t.fundingAssetPercent, "%"),
  ], [assets]);
}

function portfolio(pair: Pair, metric: PortfolioMetric, loans: AvailableFact | undefined, t: SignalThresholds): Decision {
  const candidate = key(pair, "portfolio", metric);
  const share = movement(pair, metric);
  const balance = movement(pair, portfolioMetrics[metric], true);
  if (!share || !balance) return { ...candidate, status: "unavailable", reason: missingReason(pair, metric) };
  if (!loans || loans.value <= 0) return { ...candidate, status: "unavailable", reason: "Latest gross loans must be positive and available." };
  return qualify(candidate, "portfolio", [share, balance], [
    threshold("Absolute share change", Math.abs(share.delta), t.portfolioPoints, "pp"),
    threshold("Absolute balance change / latest gross loans", 100 * Math.abs(balance.delta) / loans.value, t.portfolioLoanPercent, "%"),
  ], [loans]);
}

function growthDivergence(pair: Pair, t: SignalThresholds): Decision {
  const candidate = key(pair, "loan-deposit-divergence", "grossLoans");
  const loans = movement(pair, "grossLoans");
  const deposits = movement(pair, "deposits");
  if (!loans || !deposits) return { ...candidate, status: "unavailable", reason: "Comparable loan and deposit growth are required." };
  if (loans.delta * deposits.delta >= 0) {
    return { ...candidate, status: "below", reason: "Loan and deposit growth did not move in opposite directions." };
  }
  return qualify(candidate, "growth", [loans, deposits], [
    threshold("Growth gap", Math.abs(loans.delta - deposits.delta), t.growthDivergencePoints, "pp"),
    threshold("Larger absolute growth move", Math.max(Math.abs(loans.delta), Math.abs(deposits.delta)), t.growth[pair.period], "%"),
  ]);
}

function creditDivergence(pair: Pair, t: SignalThresholds): Decision {
  const candidate = key(pair, "credit-divergence", "noncurrentRatio");
  if (pair.period === "QoQ") {
    return { ...candidate, status: "withheld", reason: "Standalone-quarter charge-offs methodology is pending independent validation." };
  }
  const noncurrent = movement(pair, "noncurrentRatio");
  const chargeOff = movement(pair, "netChargeOffYtd");
  if (!noncurrent || !chargeOff) return { ...candidate, status: "unavailable", reason: "Comparable noncurrent and charge-off ratios are required." };
  const rise = threshold("Increase in noncurrent ratio", noncurrent.delta, t.ratios.noncurrentRatio, "pp");
  return qualify(candidate, "credit", [noncurrent, chargeOff], [
    rise, { label: "Change in YTD charge-off ratio", actual: chargeOff.delta, threshold: t.ratios.netChargeOffYtd, unit: "pp", operator: "<" },
  ], [], [rise]);
}

function byStrength(a: Signal, b: Signal): number {
  return b.multiple - a.multiple || a.metric.localeCompare(b.metric, "en-US") ||
    b.date.localeCompare(a.date) || a.previousDate.localeCompare(b.previousDate) || a.rule.localeCompare(b.rule);
}

function sameSeries(a: Signal, b: Signal): boolean {
  return a.rule === b.rule && a.metric === b.metric;
}

function summarizes(combined: Signal, standalone: Signal): boolean {
  return (combined.rule === "loan-deposit-divergence" && standalone.rule === "growth" &&
    combined.movements.some(change => change.metric === standalone.metric)) ||
    (combined.rule === "credit-divergence" && standalone.rule === "ratio" && standalone.metric === "noncurrentRatio");
}

function leadFor(candidates: readonly Signal[], latestDate: string | undefined, prioritizeCoverage: boolean) {
  const coverageIsContext = !prioritizeCoverage && candidates.some(signal => signal.metric === "noncurrentRatio");
  const eligible = coverageIsContext ? candidates.filter(signal => signal.metric !== "allowanceCoverage") : candidates;
  const current = eligible.filter(signal => signal.date === latestDate);
  if (!current.length) return eligible[0];

  // Show a qualifying quarterly reversal before its annual net move.
  const directionFirst = current.filter(signal => signal.period === "QoQ" || !current.some(other =>
    other.period === "QoQ" && signal.movements.some(change => other.movements.some(quarter =>
      quarter.metric === change.metric && quarter.unit === change.unit &&
      quarter.basis === change.basis && quarter.delta * change.delta < 0)),
  ));
  return directionFirst.find(signal => !directionFirst.some(other => summarizes(other, signal)));
}

function groupsFrom(decisions: readonly Decision[], latestDate: string | undefined, prioritizeCoverage: boolean): Development[] {
  const eligible = decisions.flatMap(decision => decision.status === "qualified" ? [decision.signal] : []);
  const unique = eligible.filter(signal => !eligible.some(other =>
    signal.date === other.date && signal.previousDate === other.previousDate && summarizes(other, signal),
  ));
  const topics = new Map<Topic, Signal[]>();
  for (const signal of unique.sort(byStrength)) {
    const candidates = topics.get(signal.topic) ?? [];
    const continuesHistory = signal.period === "QoQ" && unique.some(other =>
      other.period === "QoQ" && sameSeries(signal, other) &&
      (signal.previousDate === other.date || signal.date === other.previousDate),
    );
    // Keep the strongest example of each directional move, the current
    // endpoints, and consecutive qualifying changes as supporting history.
    if (signal.date === latestDate || continuesHistory || !candidates.some(item =>
      sameSeries(item, signal) && item.period === signal.period &&
      Math.sign(item.movements[0]?.delta ?? 0) === Math.sign(signal.movements[0]?.delta ?? 0),
    )) {
      candidates.push(signal);
      topics.set(signal.topic, candidates);
    }
  }
  return [...topics].flatMap(([topic, candidates]) => {
    const lead = leadFor(candidates, latestDate, prioritizeCoverage);
    return lead ? [{ topic, lead, related: candidates.filter(signal => signal !== lead) }] : [];
  });
}

export function evaluateDevelopments(
  brief: Brief,
  thresholds: SignalThresholds = provisionalThresholds,
  { prioritizeCoverage = false } = {},
) {
  const movementGates = [
    ...Object.values(thresholds.growth), ...Object.values(thresholds.ratios), thresholds.fundingAssetPercent,
    thresholds.growthDivergencePoints, thresholds.portfolioPoints, thresholds.portfolioLoanPercent,
  ];
  const denominatorGates = [thresholds.allowanceMinNoncurrentPercent, thresholds.allowanceMinNoncurrentK];
  if (movementGates.some(value => !Number.isFinite(value) || value <= 0)
    || denominatorGates.some(value => !Number.isFinite(value) || value < 0)) {
    throw new RangeError("Movement thresholds must be finite and positive, and denominator minima must be finite and nonnegative.");
  }
  const latest = brief.quarters.at(-1);
  const assets = latest && available(latest, "assets");
  const loans = latest && available(latest, "grossLoans");
  const decisions = pairs(brief).flatMap(pair => [
    ...growthMetrics.map(metric => growth(pair, metric, thresholds)),
    ...(Object.keys(ratioTopics) as RatioMetric[]).filter(metric => {
      const basis = metrics[metric].basis;
      return pair.period === "YoY" || (basis !== "YTD" && basis !== "annualized YTD");
    }).map(metric => ratio(pair, metric, thresholds)),
    ...fundingMetrics.map(metric => funding(pair, metric, assets, thresholds)),
    ...(Object.keys(portfolioMetrics) as PortfolioMetric[]).map(metric => portfolio(pair, metric, loans, thresholds)),
    growthDivergence(pair, thresholds), creditDivergence(pair, thresholds),
  ]);
  const groups = groupsFrom(decisions, latest?.date, prioritizeCoverage);
  function rank(engagement: Engagement) {
    const order: readonly Topic[] = engagements[engagement].priorities;
    return [...groups].sort((a, b) => order.indexOf(a.topic) - order.indexOf(b.topic) || byStrength(a.lead, b.lead));
  }
  return { decisions, rankings: {
    "general-discovery": rank("general-discovery"),
    "credit-risk-review": rank("credit-risk-review"),
  } };
}
