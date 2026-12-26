import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { Source } from "../src/bankfind.js";
import type { Comparison, Fact } from "../src/brief.js";
import { metrics } from "../src/metrics.js";
import type { MetricId } from "../src/metrics.js";
import type { BriefResponse } from "../src/worker.js";
import { basisLabels, definitions, fieldGuide, groups } from "./financial-presentation.js";
import { Icon } from "./icons.js";
import { Developments } from "./developments.js";
import { MeetingPrep } from "./meeting-prep.js";
import type { BriefWorkspace } from "./brief-session.js";

const amountFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const changeFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "exceptZero",
});
const longDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const retrieval = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "UTC",
});

function Sparkline({ facts, label }: { facts: (Fact | undefined)[]; label: string }) {
  const values = facts.map(fact => fact?.status === "available" ? fact.value : undefined);
  const available = values.filter(value => value !== undefined);
  if (available.length < 2) return <span title="Insufficient trend data" aria-label="Insufficient trend data">—</span>;

  const low = Math.min(...available);
  const high = Math.max(...available);
  const points = values.flatMap((value, i) => value === undefined ? [] : [{
    i, x: 3 + 52 * i / (values.length - 1), y: high === low ? 11 : 19 - 16 * (value - low) / (high - low),
  }]);
  const path = points.map(({ i, x, y }) => `${values[i - 1] === undefined ? "M" : "L"} ${x} ${y}`).join(" ");
  return <svg className="metric-sparkline" viewBox="0 0 58 22" role="img" aria-label={`${label}, five-quarter trend`}>
    <path d={path} />
    {points.map(({ i, x, y }) => <circle key={i} cx={x} cy={y} r={i === values.length - 1 ? 2.5 : 1.6} />)}
  </svg>;
}

function parseDate(value: string) {
  return new Date(`${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}T00:00:00Z`);
}

function isoDate(value: string) {
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}`;
}

const statuses = {
  missing: "Missing",
  invalid: "Invalid",
  unverified: "Unverified",
  inapplicable: "N/A",
} as const;

function CellValue({ item }: { item?: Fact | Comparison | undefined }) {
  if (!item) return <span className="unavailable"><span aria-hidden="true">—</span><span className="sr-only">Comparison not offered</span></span>;
  if (item.status !== "available") {
    const fullLabel = item.status === "inapplicable" ? "Inapplicable" : statuses[item.status];
    return <span className={`unavailable status-${item.status}`} title={item.reason}>
      <span aria-hidden="true">{statuses[item.status]}</span><span className="sr-only">{fullLabel}. {item.reason}.</span>
    </span>;
  }
  if ("period" in item) return <>{changeFormat.format(item.value)}{item.unit === "%" ? "%" : " pp"}</>;
  return item.unit === "%" ? <>{amountFormat.format(item.value)}%</> : <>{amountFormat.format(item.value / 1000)}</>;
}

function SourceLink({ source, children }: { source: Source; children: string }) {
  return source.url.startsWith("https://api.fdic.gov/banks/")
    ? <a className="source-link" href={source.url} target="_blank" rel="noreferrer">{children} <Icon name="external" size={15} /></a>
    : <span>{children} (synthetic)</span>;
}

function filingSourceText(source: Source) {
  return `Retrieved ${retrieval.format(new Date(source.retrievedAt))} UTC`;
}

function formatRaw(value: unknown) {
  return typeof value === "number" || typeof value === "string" ? String(value) : "Unavailable";
}

function MetricDialog({ id, brief, close }: { id: MetricId; brief: BriefResponse; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const metric = metrics[id];
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const changes = brief.comparisons.filter(item => item.metric === id);
  const basis = metric.basis === "annualized YTD" ? "Annualized year to date"
    : metric.basis === "annualized quarter" ? "Annualized standalone quarter" : basisLabels[metric.basis];
  const method = metric.kind === "share" ? `100 × ${metric.fields[0]} ÷ ${metric.fields[1]}`
    : metric.kind === "FDIC ratio" ? `FDIC BankFind publishes ${metric.fields[0]} in percent.${metric.guard ? ` The brief requires a valid positive ${metric.guard} denominator.` : ""}`
      : `${metric.fields[0]} as reported in thousands of USD. Displayed in millions of USD.`;
  return <dialog ref={dialog} className="metric-dialog" aria-labelledby="metric-title" onClose={close}>
    <div className="dialog-inner">
      <div className="dialog-heading">
        <div><p className="dialog-kicker">Metric definition</p><h2 id="metric-title">{metric.label}</h2></div>
        <button className="icon-button" aria-label="Close metric definition" onClick={() => dialog.current?.close()}><Icon name="close" /></button>
      </div>
      <p>{definitions[id]}</p>
      <dl className="dialog-method">
        <div><dt>Basis</dt><dd>{basis}</dd></div>
        <div><dt>Calculation or source</dt><dd>{method}</dd></div>
        <div><dt>BankFind fields</dt><dd>{metric.fields.map(field => <code key={field}>{field}</code>)}</dd></div>
      </dl>
      <h3>Reported inputs by quarter</h3>
      <ul className="dialog-values">
        {brief.quarters.map(quarter => {
          const fact = quarter.facts[id];
          return <li key={quarter.date}>
            <time dateTime={isoDate(quarter.date)}>{shortDate.format(parseDate(quarter.date))}</time>
            <div>{fact && Object.entries(fact.inputs).map(([field, raw]) =>
              <span key={field}><code>{field}</code> {formatRaw(raw)}</span>)}
              {fact && fact.status !== "available" && <span>{fact.reason}</span>}
            </div>
          </li>;
        })}
      </ul>
      {changes.length > 0 && <div className="dialog-comparisons">
        <h3>Comparison method</h3>
        <p>{metric.unit === "%" ? "Current ratio minus the same-basis prior ratio, in percentage points." :
          "100 × (current balance ÷ prior balance − 1). The prior balance must be positive."}</p>
        {changes.map(change => <p key={change.period}><strong>{change.period}</strong> compares {longDate.format(parseDate(change.date))}
          {" with "}{longDate.format(parseDate(change.previousDate))}.{" "}
          {change.status !== "available" && <>{change.reason}.</>}</p>)}
      </div>}
      <div className="dialog-links">
        <SourceLink source={brief.financialSource}>BankFind financial records</SourceLink>
        <a className="source-link" href={fieldGuide} target="_blank" rel="noreferrer">FDIC field guide <Icon name="external" size={15} /></a>
      </div>
    </div>
  </dialog>;
}

export function BriefView({ brief, onBack, onRefresh, headingRef, workspace, onWorkspaceChange }: {
  brief: BriefResponse; onBack: () => void; onRefresh: (signal: AbortSignal) => Promise<void>; headingRef: RefObject<HTMLHeadingElement | null>;
  workspace: BriefWorkspace; onWorkspaceChange: (workspace: BriefWorkspace) => void;
}) {
  const { institution, quarters, comparisons } = brief;
  const { engagement, evidence } = workspace;
  const latest = quarters.at(-1);
  const [openMetric, setOpenMetric] = useState<MetricId | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const byMetric = new Map(comparisons.map(comparison => [`${comparison.metric}:${comparison.period}`, comparison]));
  const coverage = [
    ...brief.notes,
    ...quarters.flatMap(q => [
      ...(q.state === "missing" ? [`${longDate.format(parseDate(q.date))} · No filing returned.`] : []),
      ...(q.state === "conflict" ? [`${longDate.format(parseDate(q.date))} · Conflicting rows withheld.`] : []),
      ...(q.cblr === 1 ? [`${longDate.format(parseDate(q.date))} · Community Bank Leverage Ratio elected. Total risk-based capital is inapplicable.`] : []),
      ...(q.occupancyResidual && q.occupancyResidual.value !== 0
        ? [`${longDate.format(parseDate(q.date))} · Nonfarm balance less occupancy components: ${amountFormat.format(q.occupancyResidual.value)} USD thousands.`] : []),
    ]),
  ];
  const unavailableFields = quarters.flatMap(q => q.state === "reported" ?
    Object.values(q.facts).flatMap(fact => fact.status !== "available" && fact.status !== "inapplicable"
      ? [{ date: q.date, fact }] : []) : []);
  const regulator = ({ FED: "Federal Reserve", FDIC: "FDIC", OCC: "OCC" } as Record<string, string>)[institution.regulator ?? ""]
    ?? institution.regulator ?? "Unavailable";

  return <article className="brief-page">
    <button className="back-button" onClick={onBack}><Icon name="left" size={18} /> Institution search</button>
    <div className="brief-header">
      <div>
        <p className="brief-kicker">{brief.meetingPrepMode === "recorded" ? "Recorded example · Frozen public data" : "Factual research brief"}</p>
        <h1 ref={headingRef} tabIndex={-1}>{institution.name}</h1>
        <p className="institution-location"><Icon name="pin" size={16} /> {[institution.city, institution.state].filter(Boolean).join(", ") || "Location unavailable"} · Active FDIC-insured bank</p>
      </div>
      <div className="report-date">
        <span>{brief.synthetic ? "Synthetic fixture" : brief.meetingPrepMode === "recorded" ? "Frozen reporting period" : "Latest reporting period"}</span>
        <strong>{latest ? longDate.format(parseDate(latest.date)) : "Unavailable"}</strong>
      </div>
    </div>

    <dl className="institution-details" aria-label="Institution identity">
      <div><dt>FDIC certificate</dt><dd>{institution.certificate}</dd></div>
      <div><dt>Bank RSSD</dt><dd>{institution.bankRssd ?? "Unavailable"}</dd></div>
      <div><dt>Primary regulator</dt><dd>{regulator}</dd></div>
      <div className="holder"><dt>Regulatory top holder</dt><dd>{institution.topHolder?.name ?? "No verified holder supplied"}
        {institution.topHolder?.rssd && <span className="holder-rssd">RSSD {institution.topHolder.rssd}</span>}</dd></div>
    </dl>

    <nav className="section-nav" aria-label="Brief sections">
      <a href="#key-developments">Key Developments</a>
      <a href="#meeting-prep">Meeting prep</a>
      {groups.map(group => <a key={group.id} href={`#${group.id}`}>{group.label}</a>)}
      <a href="#sources-coverage">Sources & coverage</a>
    </nav>

    <Developments brief={brief} engagement={engagement} evidence={evidence}
      setEngagement={value => onWorkspaceChange({ engagement: value, evidence: [] })}
      toggleEvidence={topic => onWorkspaceChange({
        engagement, evidence: evidence.includes(topic) ? evidence.filter(item => item !== topic) : [...evidence, topic],
      })} />
    <MeetingPrep key={`${brief.snapshotId}:${engagement}`} brief={brief} engagement={engagement} refresh={onRefresh} />

    <div className="financial-intro">
      <h2>Five-quarter financials</h2>
      <p>Amounts in USD millions. Ratio changes in percentage points (pp). Trend charts scale to each metric and leave gaps for unavailable quarters.</p>
      {quarters.length > 0 && <p className="scroll-hint">Scroll each table horizontally to see all periods.</p>}
    </div>
    {!quarters.length && <p className="notice">No valid financial quarters were returned for this bank.</p>}
    {quarters.length > 0 && groups.map(group => <section className="financial-group" key={group.id} id={group.id} aria-labelledby={`${group.id}-heading`}>
      <h3 id={`${group.id}-heading`}>{group.label}</h3>
      {group.id === "loan-portfolio" && <p className="group-note">Shares use total bank gross loans and leases. Occupancy rows break down nonfarm nonresidential.</p>}
      <div className="table-scroll" tabIndex={0} role="region" aria-label={`${group.label} financial table`}>
        <table className="financial-table" aria-labelledby={`${group.id}-heading`}>
          <thead><tr><th scope="col">Metric</th><th scope="col">Basis</th><th scope="col" className="trend">Trend</th>
            {quarters.map(q => <th key={q.date} scope="col" className={q.date === latest?.date ? "latest" : undefined}>
              <time title={longDate.format(parseDate(q.date))} dateTime={isoDate(q.date)}>{shortDate.format(parseDate(q.date))}</time>
            </th>)}
            <th className="delta" scope="col"><abbr title="Year over year">YoY</abbr></th>
            <th className="delta" scope="col"><abbr title="Quarter over quarter">QoQ</abbr></th>
          </tr></thead>
          <tbody>{group.metrics.map(id => <tr key={id}>
            <th scope="row" className={metrics[id].parent ? "component" : undefined}>
              <button className="metric-button" aria-label={`Definition for ${metrics[id].label}, ${metrics[id].basis}`}
                onClick={event => { trigger.current = event.currentTarget; setOpenMetric(id); }}>
                {metrics[id].label}<span className="info-mark" aria-hidden="true">i</span>
              </button>
            </th>
            <td className="basis" title={metrics[id].basis}>{basisLabels[metrics[id].basis]}</td>
            <td className="trend"><Sparkline facts={quarters.map(q => q.facts[id])} label={metrics[id].label} /></td>
            {quarters.map(q => <td key={q.date} className={q.date === latest?.date ? "latest" : undefined}><CellValue item={q.facts[id]} /></td>)}
            <td className="delta"><CellValue item={byMetric.get(`${id}:YoY`)} /></td>
            <td className="delta"><CellValue item={byMetric.get(`${id}:QoQ`)} /></td>
          </tr>)}</tbody>
        </table>
      </div>
    </section>)}

    <section id="sources-coverage" className="sources-section" aria-labelledby="sources-heading">
      <h2 id="sources-heading">Sources & coverage</h2>
      <div className="source-grid">
        <div><h3>Institution record</h3><SourceLink source={brief.institutionSource}>View source record</SourceLink>
          <p>{filingSourceText(brief.institutionSource)}</p>
          {institution.updated && <p>Institution record date {institution.updated}</p>}
        </div>
        <div><h3>Quarterly financials</h3><SourceLink source={brief.financialSource}>View financial records</SourceLink>
          <p>{filingSourceText(brief.financialSource)}</p>
          {brief.financialSource.index && <p>BankFind index <code>{brief.financialSource.index}</code></p>}
        </div>
      </div>
      <ul className="coverage">
        <li>Financials cover the bank identified by its FDIC certificate. BankFind’s regulatory top holder may be an indirect owner.</li>
        <li>Latest YoY compares the same quarter a year earlier. Latest QoQ compares the prior calendar quarter when the reporting basis permits.</li>
        <li>Key Developments uses provisional thresholds. ROAE, net interest margin, efficiency, and standalone-quarter charge-offs are pending methodology validation for prioritization.</li>
        {coverage.map((note, i) => <li key={i}>{note}</li>)}
      </ul>
      {unavailableFields.length > 0 && <details className="coverage-details">
        <summary>{unavailableFields.length} unavailable metric entries</summary>
        <ul>{unavailableFields.map(({ date, fact }) =>
          <li key={fact.id}>{longDate.format(parseDate(date))} · {metrics[fact.metric].label} ({basisLabels[fact.basis]}) · {fact.status}: {fact.reason}</li>)}
        </ul>
      </details>}
    </section>
    {openMetric && <MetricDialog id={openMetric} brief={brief} close={() => {
      setOpenMetric(null);
      trigger.current?.focus();
    }} />}
  </article>;
}
