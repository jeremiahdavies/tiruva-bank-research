import { readRecord } from "./bankfind.js";
import type { Brief, Fact } from "./brief.js";
import { meetingConfig, meetingLimits } from "./meeting-config.js";
import type { MeetingSection } from "./meeting-config.js";
import { metrics } from "./metrics.js";
import type { Engagement } from "./signal-config.js";
import type { Development, Signal } from "./signals.js";

type AvailableFact = Extract<Fact, { status: "available" }>;
export type MeetingItem = { text: string; evidence_ids: string[] };
type MeetingLists = Record<MeetingSection, MeetingItem[]>;

export type MeetingOutput = MeetingLists & (
  | { status: "ready"; reason: "none" }
  | { status: "abstain"; reason: "insufficient_evidence" }
);

export const meetingSections = Object.keys(meetingLimits) as MeetingSection[];

export function meetingSchema(evidenceIds: readonly string[]) {
  return {
    type: "object", additionalProperties: false, required: ["status", "reason", ...meetingSections],
    properties: {
      status: { type: "string", enum: ["ready", "abstain"] },
      reason: { type: "string", enum: ["none", "insufficient_evidence"] },
      ...Object.fromEntries(meetingSections.map(section => [section, {
        type: "array", maxItems: meetingLimits[section],
        items: {
          type: "object", additionalProperties: false, required: ["text", "evidence_ids"],
          properties: {
            text: { type: "string", minLength: 12, maxLength: 420,
              ...(section === "explanations" ? { pattern: "^One possibility is that " } : {}),
              ...(section === "managementQuestions" ? { pattern: "^(How|What|Which|Where|When|Who|To what extent) .+[?]$" } : {}),
            },
            evidence_ids: { type: "array", minItems: 1, maxItems: 4, items: { $ref: "#/$defs/evidence_id" } },
          },
        },
      }])),
    },
    $defs: { evidence_id: { type: "string", enum: evidenceIds } },
  };
}

export class MeetingError extends Error {
  telemetry?: MeetingTelemetry;

  constructor(readonly code: "provider" | "timeout" | "invalid-output" | "invalid-evidence" | "input-limit", message: string) {
    super(message);
    this.name = "MeetingError";
  }
}

function invalidOutput(): never {
  throw new MeetingError("invalid-output", "Meeting prep did not pass validation. The factual brief is still available.");
}

function exactKeys(record: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(record).length === keys.length && keys.every(key => Object.hasOwn(record, key));
}

export function validateMeetingOutput(payload: unknown, allowedEvidence: ReadonlySet<string>): MeetingOutput {
  if (!readRecord(payload) || !exactKeys(payload, ["status", "reason", ...meetingSections])) invalidOutput();
  const lists = { explanations: [], managementQuestions: [], documentRequests: [], furtherResearch: [] } as MeetingLists;
  const seen = new Set<string>();
  for (const section of meetingSections) {
    const entries = payload[section];
    if (!Array.isArray(entries) || entries.length > meetingLimits[section]) invalidOutput();
    for (const entry of entries as unknown[]) {
      if (!readRecord(entry) || !exactKeys(entry, ["text", "evidence_ids"]) || typeof entry.text !== "string"
          || !Array.isArray(entry.evidence_ids)) invalidOutput();
      const text = entry.text.trim();
      if (text.length < 12 || text.length > 420 || /[\n\r<>]/.test(text) || /https?:|\bwww\./i.test(text)
          || /\d/.test(text.replace(/\bTier 1\b/gi, ""))
          || /\b(?:CAMELS|noncompliant|out of compliance|in compliance|regulatory violation|elevated risk)\b/i.test(text)) invalidOutput();
      if (section === "explanations" && !/^One possibility is that /i.test(text)) invalidOutput();
      if (section === "managementQuestions" &&
          (!/^(?:how|what|which|where|when|who|to what extent)\b/i.test(text) || !text.endsWith("?"))) invalidOutput();
      const normalized = text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      if (seen.has(normalized)) invalidOutput();
      seen.add(normalized);
      const ids: unknown[] = entry.evidence_ids;
      if (ids.length < 1 || ids.length > 4 || new Set(ids).size !== ids.length ||
          !ids.every((id): id is string => typeof id === "string" && allowedEvidence.has(id))) {
        throw new MeetingError("invalid-evidence", "Meeting prep referenced evidence outside this brief. The factual brief is still available.");
      }
      lists[section].push({ text, evidence_ids: ids });
    }
  }
  if (payload.status === "ready" && payload.reason === "none" && seen.size > 0) return { ...lists, status: "ready", reason: "none" };
  if (payload.status === "abstain" && payload.reason === "insufficient_evidence" && seen.size === 0) return { ...lists, status: "abstain", reason: "insufficient_evidence" };
  return invalidOutput();
}

function compactSignal(signal: Signal) {
  return {
    rule: signal.rule, period: signal.period, from: signal.previousDate, to: signal.date,
    changes: signal.movements.map(m => ({ metric: m.metric, delta: m.delta, changeUnit: m.unit, basis: m.basis,
      endpoint_ids: m.evidence })),
    evidence_ids: signal.evidence,
  };
}

export function prepareEvidence(brief: Brief, groups: readonly Development[]) {
  const facts = new Map(brief.quarters.flatMap(q => [...q.facts.values()].map(fact => [fact.id, fact] as const)));
  const developments = groups.map(group => ({
    topic: group.topic,
    lead: compactSignal(group.lead),
    related: group.related.slice(0, 2).map(compactSignal),
  }));
  const ids = new Set(developments.flatMap(group => [group.lead, ...group.related].flatMap(signal => signal.evidence_ids)));
  const evidence = [...ids].map(id => facts.get(id)).filter((fact): fact is AvailableFact => fact?.status === "available");
  if (ids.size !== evidence.length) throw new MeetingError("invalid-evidence", "The brief contains incomplete evidence.");
  const data = {
    entityScope: "FDIC-insured bank",
    reportingDate: brief.quarters.at(-1)?.date ?? null,
    missingPeriods: brief.quarters.filter(q => q.state !== "reported").map(q => q.date),
    developments,
    evidence: evidence.map(fact => ({
      id: fact.id, metric: metrics[fact.metric].label, date: fact.date, value: fact.value, unit: fact.unit, basis: fact.basis,
    })),
  };
  const serialized = JSON.stringify(data);
  if (new TextEncoder().encode(serialized).length > meetingConfig.maxEvidenceBytes) {
    throw new MeetingError("input-limit", "The evidence exceeds the meeting-prep limit. The factual brief is still available.");
  }
  return { serialized, ids };
}

export type Usage = { inputTokens: number; cachedInputTokens: number; outputTokens: number };
export type ProviderResult = { text: string | null; usage: Usage | null; status: "completed" | "refused" | "incomplete" };
export type MeetingProvider = {
  mode: "live" | "mocked";
  generate: (evidence: string, engagement: Engagement, signal: AbortSignal, evidenceIds: readonly string[]) => Promise<ProviderResult>;
};
export type MeetingTelemetry = {
  mode: MeetingProvider["mode"];
  model: string;
  promptVersion: string;
  modelCalls: 0 | 1;
  latencyMs: number;
  usage: Usage | null;
  estimatedCostUsd: number | null;
};

export function generateMeetingPrep(
  brief: Brief, groups: readonly Development[], engagement: Engagement, provider: MeetingProvider, signal: AbortSignal,
) {
  return generatePreparedMeetingPrep(groups.length ? prepareEvidence(brief, groups) : null, engagement, provider, signal);
}

export async function generatePreparedMeetingPrep(
  evidence: ReturnType<typeof prepareEvidence> | null, engagement: Engagement, provider: MeetingProvider, signal: AbortSignal,
) {
  const start = Date.now();
  let usage: Usage | null = null;
  let modelCalls: 0 | 1 = 0;
  const telemetry = (): MeetingTelemetry => ({
    mode: provider.mode, model: meetingConfig.model, promptVersion: meetingConfig.promptVersion,
    modelCalls, latencyMs: Math.max(0, Date.now() - start), usage,
    estimatedCostUsd: usage ? (
      (usage.inputTokens - usage.cachedInputTokens) * meetingConfig.prices.input +
      usage.cachedInputTokens * meetingConfig.prices.cachedInput + usage.outputTokens * meetingConfig.prices.output
    ) / 1_000_000 : null,
  });
  try {
    if (!evidence) {
      const output: MeetingOutput = {
        status: "abstain", reason: "insufficient_evidence",
        explanations: [], managementQuestions: [], documentRequests: [], furtherResearch: [],
      };
      return { output, telemetry: { ...telemetry(), estimatedCostUsd: 0 } };
    }
    const deadline = AbortSignal.timeout(meetingConfig.timeoutMs);
    modelCalls = 1;
    let result: ProviderResult;
    try {
      result = await provider.generate(evidence.serialized, engagement, AbortSignal.any([deadline, signal]), [...evidence.ids]);
    } catch (error) {
      if (deadline.aborted) throw new MeetingError("timeout", "Meeting prep timed out. You can try again.");
      if (error instanceof MeetingError) throw error;
      throw new MeetingError("provider", "The meeting-prep provider is unavailable. You can try again.");
    }
    usage = result.usage;
    if (result.status !== "completed") {
      throw new MeetingError("provider", "The provider did not complete meeting prep. The factual brief is still available.");
    }
    let parsed: unknown;
    try { parsed = JSON.parse(result.text ?? ""); } catch { invalidOutput(); }
    const output = validateMeetingOutput(parsed, evidence.ids);
    return { output, telemetry: telemetry() };
  } catch (error) {
    if (error instanceof MeetingError) {
      error.telemetry = telemetry();
      console.info(JSON.stringify({ event: "meeting_prep", status: error.code, engagement, ...error.telemetry }));
    }
    throw error;
  }
}
