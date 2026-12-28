import { analysisVersion, canonicalJson } from "./analysis-input.js";
import type { AnalysisInput } from "./analysis-input.js";
import type { AnalysisStore } from "./analysis-store.js";
import { meetingConfig } from "./meeting-config.js";
import { generatePreparedMeetingPrep, MeetingError } from "./meeting-prep.js";
import type { MeetingProvider } from "./meeting-prep.js";

export class AnalysisError extends Error {
  constructor(readonly code: "approval-required" | "stale" | "already-attempted" | "reservation-denied" | "dispatch-denied" | "accounting-unavailable") {
    super("Meeting prep is unavailable for this request. The factual brief is still available.");
  }
}

/** The caller must rebuild input from current FDIC data immediately before execution. */
export async function executeApprovedAnalysis(
  store: AnalysisStore, approvedId: string, input: AnalysisInput, provider: MeetingProvider, signal: AbortSignal,
) {
  try {
    const job = await store.job(approvedId);
    if (!job || job.certificate !== input.certificate || job.engagement !== input.engagement) {
      throw new AnalysisError("approval-required");
    }
    if (approvedId !== input.id ||
        input.versionJson !== canonicalJson({ ...analysisVersion, mode: provider.mode })) {
      await store.markStale(approvedId);
      throw new AnalysisError("stale");
    }
    const saved = await store.lookupValidated(input);
    if (saved) return {
      output: saved.output,
      telemetry: { ...saved.telemetry, modelCalls: 0 as const, latencyMs: 0, usage: null, estimatedCostUsd: 0 },
      analysis: { id: saved.id, frozenSnapshotId: saved.frozenSnapshotId, generatedAt: saved.generatedAt, reused: true },
    };
    if (input.groups.length === 0 && (job.state === "approved" || job.state === "abstained")) {
      await store.abstain(input);
      return generatePreparedMeetingPrep(null, input.engagement, provider, signal);
    }
    if (job.state !== "approved") throw new AnalysisError("already-attempted");
    if (signal.aborted) throw new AnalysisError("reservation-denied");
    // Expired claims become terminal. Recovery never makes a job eligible to run again.
    await store.recoverExpired();
    const token = await store.claim(input);
    if (!token) throw new AnalysisError("reservation-denied");

    const deadline = await store.dispatchDeadline(input.id, token);
    // The result may have been delayed after D1 evaluated the lease. Leave the
    // full provider timeout available, and do not await anything before dispatch.
    if (deadline === null || deadline <= Date.now() + meetingConfig.timeoutMs || signal.aborted) {
      await store.cancelBeforeDispatch(input.id, token);
      await store.recoverExpired();
      throw new AnalysisError("dispatch-denied");
    }
    let result;
    try {
      result = await generatePreparedMeetingPrep(input.evidence, input.engagement, provider, signal);
    } catch (error) {
      const telemetry = error instanceof MeetingError ? error.telemetry ?? null : null;
      const outcome = error instanceof MeetingError ? error.code : "unknown";
      const state = telemetry?.estimatedCostUsd == null ? "uncertain" : "failed";
      await store.finish(input.id, token, { state, outcome, telemetry });
      throw error;
    }
    const { output, telemetry } = result;
    const ready = output.status === "ready";
    const finished = await store.finish(input.id, token,
      { state: ready ? "validated" : "abstained", outcome: output.status, telemetry, output });
    if (!finished) throw new AnalysisError("accounting-unavailable");
    if (!ready) return result;
    const artifact = await store.lookupValidated(input);
    if (!artifact) throw new AnalysisError("accounting-unavailable");
    return { ...result, analysis: { id: artifact.id, frozenSnapshotId: artifact.frozenSnapshotId,
      generatedAt: artifact.generatedAt, reused: false } };
  } catch (error) {
    if (error instanceof AnalysisError || error instanceof MeetingError) throw error;
    throw new AnalysisError("accounting-unavailable");
  }
}
