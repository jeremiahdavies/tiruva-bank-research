import type { Brief } from "./brief.js";
import { selectedDevelopments, snapshotId } from "./brief-wire.js";
import type { toWire } from "./brief-wire.js";
import { meetingConfig } from "./meeting-config.js";
import { prepareEvidence } from "./meeting-prep.js";
import type { MeetingProvider } from "./meeting-prep.js";
import type { Engagement } from "./signal-config.js";

type WireBrief = ReturnType<typeof toWire>;

export const analysisVersion = {
  model: meetingConfig.model,
  prompt: meetingConfig.promptVersion,
  schema: "meeting-output-v1",
  methodology: "bank-brief-m3.1",
  identity: "analysis-input-v1",
};

export type AnalysisVersion = { [Key in keyof typeof analysisVersion]: string };

export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) => {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) return entry;
    const record = entry as Record<string, unknown>;
    return Object.fromEntries(Object.keys(record).sort().map(key => [key, record[key]]));
  });
}

async function digest(content: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function materialHash(wire: WireBrief, evidenceJson: string) {
  const keepSourceUrl = ({ url }: WireBrief["financialSource"]) => ({ url });
  const facts = {
    ...wire,
    institutionSource: keepSourceUrl(wire.institutionSource),
    financialSource: keepSourceUrl(wire.financialSource),
    quarters: wire.quarters.map(quarter => ({
      ...quarter,
      facts: Object.fromEntries(Object.entries(quarter.facts).map(([key, fact]) =>
        [key, { ...fact, source: keepSourceUrl(fact.source) }])),
    })),
  };
  return digest(canonicalJson({ facts, evidence: JSON.parse(evidenceJson) as unknown }));
}

export async function prepareAnalysis(
  brief: Brief, wire: WireBrief, engagement: Engagement, mode: MeetingProvider["mode"],
  version: AnalysisVersion = analysisVersion,
) {
  const groups = selectedDevelopments(wire, engagement);
  const evidence = prepareEvidence(brief, groups);
  const [snapshot, material] = await Promise.all([snapshotId(wire), materialHash(wire, evidence.serialized)]);
  const versionJson = canonicalJson({ ...version, mode });
  const certificate = brief.institution.certificate;
  const id = await digest(canonicalJson({ certificate, engagement, material, version: JSON.parse(versionJson) as unknown }));
  return { id, certificate, engagement, material, versionJson, mode, wire, snapshot, evidence, groups };
}

export type AnalysisInput = Awaited<ReturnType<typeof prepareAnalysis>>;
