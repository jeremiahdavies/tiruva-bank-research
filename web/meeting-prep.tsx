import { useEffect, useRef, useState } from "react";
import type { Fact } from "../src/brief.js";
import { metrics } from "../src/metrics.js";
import type { MeetingResponse, BriefResponse } from "../src/worker.js";
import type { Engagement } from "../src/signal-config.js";
import { engagements } from "../src/signal-config.js";
import { basisLabels } from "./financial-presentation.js";
import { Icon } from "./icons.js";

type State =
  | { kind: "idle" | "loading" | "refreshing" }
  | { kind: "error"; message: string; stale: boolean }
  | { kind: "ready"; result: MeetingResponse };

const sections = {
  explanations: "Potential explanations",
  managementQuestions: "Management questions",
  documentRequests: "Document requests",
  furtherResearch: "Further research",
} as const;
const labels = Object.keys(sections) as (keyof typeof sections)[];
const money = new Intl.NumberFormat("en-US", { maximumFractionDigits: 6, style: "currency", currency: "USD" });
const measurement = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

function displayDate(value: string) {
  return date.format(new Date(`${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}T00:00:00Z`));
}

function Evidence({ ids, facts }: { ids: string[]; facts: ReadonlyMap<string, Fact> }) {
  return <details className="prep-evidence">
    <summary>Evidence <span className="sr-only">for this item</span></summary>
    <ul>{ids.map(id => {
      const fact = facts.get(id);
      if (fact?.status !== "available") return null;
      const value = measurement.format(fact.value);
      return <li key={id}>
        <strong>{metrics[fact.metric].label}</strong> · {displayDate(fact.date)} · {basisLabels[fact.basis]} · {value}{fact.unit === "%" ? "%" : " USD thousands"}
        <code>{id}</code>
        {fact.source.url.startsWith("https://api.fdic.gov/banks/") && <a href={fact.source.url} target="_blank" rel="noreferrer">BankFind records <Icon name="external" size={12} /></a>}
      </li>;
    })}</ul>
  </details>;
}

export function MeetingPrep({ brief, engagement, refresh }: {
  brief: BriefResponse; engagement: Engagement; refresh: (signal: AbortSignal) => Promise<void>;
}) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const facts = new Map(brief.quarters.flatMap(q => Object.values(q.facts).map(fact => [fact.id, fact] as const)));

  async function generate() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setState({ kind: "loading" });
    const query = new URLSearchParams({ cert: brief.institution.certificate, engagement, snapshot: brief.snapshotId });
    try {
      const response = await fetch(`/api/meeting-prep?${query}`, { method: "POST", signal: controller.signal });
      const body: unknown = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        const message = (body as { error?: { message?: unknown } } | null)?.error?.message;
        setState({ kind: "error", stale: response.status === 409,
          message: typeof message === "string" ? message : "Meeting prep is unavailable. You can try again." });
        return;
      }
      const result = body as Partial<MeetingResponse> | null;
      if (result?.certificate !== brief.institution.certificate || result.engagement !== engagement || result.snapshotId !== brief.snapshotId) {
        setState({ kind: "error", stale: true, message: "The response belongs to a different brief. Refresh and try again." });
        return;
      }
      if (!result.output || !result.telemetry || !labels.every(section =>
        Array.isArray(result.output?.[section]) && result.output[section].every(item =>
          typeof item?.text === "string" && Array.isArray(item.evidence_ids) && item.evidence_ids.length > 0 &&
          item.evidence_ids.every(id => facts.get(id)?.status === "available")),
      ) || !["ready", "abstain"].includes(result.output.status)) {
        throw new Error("Invalid meeting-prep response");
      }
      setState({ kind: "ready", result: result as MeetingResponse });
    } catch {
      if (!controller.signal.aborted) setState({ kind: "error", stale: false,
        message: "Meeting prep could not be loaded. The factual brief is still available." });
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  async function refreshFacts() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setState({ kind: "refreshing" });
    try {
      await refresh(controller.signal);
      if (!controller.signal.aborted) setState({ kind: "idle" });
    } catch {
      if (!controller.signal.aborted) setState({ kind: "error", stale: true,
        message: "The brief could not be refreshed. The previously loaded facts are still available." });
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  const recorded = brief.meetingPrepMode === "recorded";
  const isPublic = brief.meetingPrepMode === "public";
  const recording = recorded ? brief.recordedMeetingPrep?.[engagement] : undefined;
  const result = recorded
    ? recording?.snapshotId === brief.snapshotId && recording.certificate === brief.institution.certificate &&
      recording.engagement === engagement && recording.telemetry.mode === "live" ? recording : undefined
    : !isPublic && state.kind === "ready" ? state.result : undefined;
  return <section id="meeting-prep" className="meeting-prep" aria-labelledby="meeting-prep-heading">
    <div className="meeting-heading">
      <div>
        <h2 id="meeting-prep-heading">Meeting preparation</h2>
        <p>{engagements[engagement].label}{recorded ? " · Recorded AI output from frozen data" : isPublic ? " · Factual brief" : brief.meetingPrepMode === "mocked" ? " · Mocked preview" : " · AI-assisted"}</p>
      </div>
      {!recorded && !isPublic && <button type="button" className="button primary" onClick={() => void generate()}
        disabled={brief.meetingPrepMode === "unconfigured" || state.kind === "loading" || state.kind === "refreshing" || (state.kind === "error" && state.stale)}>
        {state.kind === "loading" ? "Generating…" : "Generate Meeting Prep"}
      </button>}
    </div>
    {isPublic && <p className="prep-status">Live FDIC research is available. AI-assisted meeting preparation remains in validation.</p>}
    {recorded && !result && <p className="prep-status">No reviewed recording for this engagement.</p>}
    {brief.meetingPrepMode === "unconfigured" && <p className="prep-status">Meeting prep is unavailable until a provider is configured.</p>}
    {state.kind === "loading" && <p className="prep-status" role="status">Preparing evidence-linked meeting notes…</p>}
    {state.kind === "refreshing" && <p className="prep-status" role="status">Refreshing the factual brief…</p>}
    {state.kind === "error" && <div className="prep-status prep-error" role="alert">
      <p>{state.message}</p>
      {state.stale && <button type="button" className="button secondary" onClick={() => void refreshFacts()}>Refresh brief</button>}
    </div>}
    {result?.output.status === "abstain" && <p className="prep-status" role="status">
      There is insufficient evidence for meeting prep. The factual brief is still available.
    </p>}
    {result?.output.status === "ready" && <div className="meeting-sections">
      {labels.map(section => {
        const items = result.output[section];
        return items.length > 0 && <div key={section}>
          <h3>{sections[section]}</h3>
          <ol>{items.map(item => <li key={item.text}><p>{item.text}</p><Evidence ids={item.evidence_ids} facts={facts} /></li>)}</ol>
        </div>;
      })}
    </div>}
    {result && <details className="prep-telemetry">
      <summary>Generation details</summary>
      <p>{result.telemetry.mode === "mocked" ? "Mocked run" : result.telemetry.model} · {result.telemetry.promptVersion} · {result.telemetry.modelCalls} calls · {result.telemetry.latencyMs} ms</p>
      {result.telemetry.usage && <p>{result.telemetry.usage.inputTokens} input tokens · {result.telemetry.usage.cachedInputTokens} cached · {result.telemetry.usage.outputTokens} output tokens</p>}
      {result.telemetry.estimatedCostUsd !== null && <p>Estimated model cost {money.format(result.telemetry.estimatedCostUsd)}</p>}
    </details>}
  </section>;
}
