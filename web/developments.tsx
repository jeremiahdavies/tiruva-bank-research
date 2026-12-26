import { useId } from "react";
import { metrics } from "../src/metrics.js";
import type { Fact } from "../src/brief.js";
import type { MetricId } from "../src/metrics.js";
import { engagements, topicLabels } from "../src/signal-config.js";
import type { Engagement, Topic } from "../src/signal-config.js";
import type { Development, Movement, Signal } from "../src/signals.js";
import type { BriefResponse } from "../src/worker.js";
import { basisLabels } from "./financial-presentation.js";
import { Icon } from "./icons.js";

const number = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const precise = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 15 });
const signed = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "exceptZero",
});
const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const shortLabels: Partial<Record<MetricId, string>> = {
  noncurrentRatio: "Noncurrent loans / adjusted gross loans",
  netLoansToDeposits: "Net loans / deposits",
  nonfarmShare: "Nonfarm nonresidential share",
};

function dateLabel(date: string) {
  return dateFormat.format(new Date(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6)}T00:00:00Z`));
}

function formatDelta(change: Movement) {
  return change.unit === "USD thousands" ? `${signed.format(change.delta / 1000)}M`
    : `${signed.format(change.delta)}${change.unit === "pp" ? " pp" : "%"}`;
}

function formatEndpoint(value: number, metric: MetricId) {
  return metrics[metric].unit === "%" ? `${number.format(value)}%` : `$${number.format(value / 1000)}M`;
}

function Statement({ signal }: { signal: Signal }) {
  const [first, second] = signal.movements;
  if (!first) return null;
  const from = dateLabel(signal.previousDate);
  const to = dateLabel(signal.date);
  const label = shortLabels[first.metric] ?? metrics[first.metric].label;
  if (second && (signal.rule === "loan-deposit-divergence" || signal.rule === "credit-divergence")) {
    const secondLabel = shortLabels[second.metric] ?? metrics[second.metric].label;
    return <>{label} changed <strong>{formatDelta(first)}</strong> and {secondLabel.toLowerCase()} changed <strong>{formatDelta(second)}</strong> from {from} to {to}.</>;
  }
  return <>{label} moved from {formatEndpoint(first.previous, first.metric)} to {formatEndpoint(first.current, first.metric)}
    {" "}(<strong>{formatDelta(first)}</strong>), {from} to {to}.</>;
}

function Evidence({ signal, facts }: { signal: Signal; facts: ReadonlyMap<string, Fact> }) {
  return <div className="development-evidence">
    <p><Statement signal={signal} /> <span className="evidence-period">{signal.period}</span></p>
    <ul>
      {signal.checks.map(check => <li key={check.label}>
        {check.label} · {precise.format(check.actual)} {check.unit} {check.operator} {precise.format(check.threshold)} {check.unit}
      </li>)}
      {signal.movements.slice(signal.rule === "loan-deposit-divergence" || signal.rule === "credit-divergence" ? 2 : 1).map(change =>
        <li key={change.metric}>{metrics[change.metric].label} · {formatEndpoint(change.previous, change.metric)}
          {" → "}{formatEndpoint(change.current, change.metric)}</li>)}
    </ul>
    {signal.metric === "allowanceCoverage" && <p>Coverage is sensitive to the size of the noncurrent balance. Review both balances alongside the ratio.</p>}
    <dl className="development-facts">
      {signal.evidence.map(id => {
        const fact = facts.get(id);
        if (!fact) return null;
        return <div key={id}>
          <dt>{dateLabel(fact.date)} · {metrics[fact.metric].label} · {basisLabels[fact.basis]}</dt>
          <dd><code>{id}</code>
            {Object.entries(fact.inputs).map(([field, raw]) => <span key={field}><code>{field}</code> {String(raw ?? "Unavailable")}</span>)}
          </dd>
        </div>;
      })}
    </dl>
  </div>;
}

function Observation({ group, facts, source, latest, open, onToggle }: {
  group: Development; facts: ReadonlyMap<string, Fact>; source: string; latest: string | undefined; open: boolean; onToggle: () => void;
}) {
  const evidenceId = useId();
  const context = group.related.find(signal => signal.metric === group.lead.metric &&
    signal.date === latest && (signal.date !== group.lead.date || signal.period !== group.lead.period)) ??
    group.related.find(signal => signal.metric === group.lead.metric && signal.date !== latest);
  return <li className="development-row">
    <div>
      <p className="development-topic">{topicLabels[group.topic]}</p>
      <p className="development-summary"><Statement signal={group.lead} /></p>
      {context && <p className="development-summary recent-context"><Statement signal={context} /></p>}
    </div>
    <button type="button" className="development-toggle" aria-expanded={open} aria-controls={evidenceId}
      onClick={onToggle}>
      Evidence<span className="sr-only"> for {topicLabels[group.topic]}</span><Icon name="chevron" size={15} />
    </button>
    <div className="development-details" id={evidenceId} hidden={!open}>
      <Evidence signal={group.lead} facts={facts} />
      {group.related.length > 0 && <details className="related-evidence">
        <summary>{group.related.length} related {group.related.length === 1 ? "movement" : "movements"}</summary>
        {group.related.map(signal => <Evidence key={`${signal.rule}:${signal.metric}:${signal.previousDate}:${signal.date}`}
          signal={signal} facts={facts} />)}
      </details>}
      {source.startsWith("https://api.fdic.gov/banks/") && <a className="source-link" href={source} target="_blank" rel="noreferrer">
        View BankFind financial records <Icon name="external" size={15} />
      </a>}
    </div>
  </li>;
}

export function Developments({ brief, engagement, setEngagement, evidence, toggleEvidence }: {
  brief: BriefResponse; engagement: Engagement; setEngagement: (engagement: Engagement) => void;
  evidence: Topic[]; toggleEvidence: (topic: Topic) => void;
}) {
  const { groups, rankings, coverageSafeguards } = brief.developments;
  const ordered = rankings[engagement];
  const facts = new Map(brief.quarters.flatMap(q => Object.values(q.facts).map(fact => [fact.id, fact] as const)));
  return <section id="key-developments" className="developments" aria-labelledby="developments-heading">
    <div className="developments-heading">
      <h2 id="developments-heading">Key Developments</h2>
      <div className="field engagement-field">
        <label htmlFor="engagement">Engagement focus</label>
        <div className="select-wrap">
          <select id="engagement" value={engagement}
            onChange={event => setEngagement(event.target.value === "credit-risk-review" ? "credit-risk-review" : "general-discovery")}>
            {Object.entries(engagements).map(([id, template]) => <option key={id} value={id}>{template.label}</option>)}
          </select>
          <Icon name="chevron" size={15} />
        </div>
      </div>
    </div>
    {ordered.length ? <ul className="development-list" aria-label={`Observations for ${engagements[engagement].label}`}>
      {ordered.map(topic => {
        const group = groups[topic];
        return group && <Observation key={`${engagement}:${topic}`} group={group} facts={facts} source={brief.financialSource.url} latest={brief.quarters.at(-1)?.date}
          open={evidence.includes(topic)} onToggle={() => toggleEvidence(topic)} />;
      })}
    </ul> : <p className="development-empty" role="status">No comparable movements met the configured thresholds.</p>}
    {coverageSafeguards.length > 0 && <details className="development-note">
      <summary>Allowance coverage safeguard applied</summary>
      <ul>{coverageSafeguards.map(guard => <li key={`${guard.previousDate}:${guard.date}`}>
        {dateLabel(guard.previousDate)} to {dateLabel(guard.date)} · {guard.checks.filter(check =>
          check.label !== "Absolute ratio change" && check.actual < check.threshold
        ).map(check => `${check.label}: ${precise.format(check.actual)} ${check.unit} (minimum ${precise.format(check.threshold)} ${check.unit})`).join("; ")}
      </li>)}</ul>
      <a href="#asset-quality">View reported allowance and noncurrent balances</a>
    </details>}
  </section>;
}
