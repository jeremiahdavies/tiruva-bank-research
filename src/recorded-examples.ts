import type { Snapshot } from "./bankfind.js";
import { buildBrief } from "./brief.js";
import { validateMeetingOutput, prepareEvidence } from "./meeting-prep.js";
import type { Engagement } from "./signal-config.js";
import { engagements } from "./signal-config.js";
import { snapshotId, toWire } from "./brief-wire.js";
import type { BriefResponse, MeetingResponse } from "./factual-api.js";

export interface RecordedExample {
  readonly certificate: string;
  readonly snapshot: Snapshot;
  readonly recordings: readonly MeetingResponse[];
}

export function exampleSummary(example: RecordedExample) {
  const name = example.snapshot.institutions.rows[0]?.NAME;
  return {
    certificate: example.certificate,
    name: typeof name === "string" ? name : example.certificate,
    reportingDate: example.snapshot.financials.rows.map(row => String(row.REPDTE)).sort().at(-1) ?? "",
    engagements: example.recordings.map(recording => recording.engagement),
  };
}

export async function recordedBrief(example: RecordedExample): Promise<BriefResponse> {
  if (example.snapshot.synthetic || example.recordings.length === 0) throw new Error("A public example needs a frozen public brief and reviewed output");
  const brief = buildBrief(example.snapshot, example.certificate);
  const wire = toWire(brief);
  const id = await snapshotId(wire);
  const recordedMeetingPrep: Partial<Record<Engagement, MeetingResponse>> = {};
  for (const recording of example.recordings) {
    const { engagement, telemetry, output } = recording;
    if (recording.snapshotId !== id || recording.certificate !== brief.institution.certificate ||
        !Object.hasOwn(engagements, engagement) || recordedMeetingPrep[engagement] ||
        telemetry.mode !== "live" || telemetry.modelCalls !== 1 || output.status !== "ready") {
      throw new Error("Recording does not match the frozen public brief or provider requirements");
    }
    const groups = wire.developments.rankings[engagement].flatMap(topic => {
      const group = wire.developments.groups[topic];
      return group ? [group] : [];
    });
    validateMeetingOutput(output, prepareEvidence(brief, groups).ids);
    recordedMeetingPrep[engagement] = recording;
  }
  return { ...wire, snapshotId: id, meetingPrepMode: "recorded", recordedMeetingPrep };
}
