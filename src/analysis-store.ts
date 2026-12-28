import type { D1Database } from "@cloudflare/workers-types/experimental/index.js";
import { canonicalJson, materialHash } from "./analysis-input.js";
import type { AnalysisInput, AnalysisVersion } from "./analysis-input.js";
import { snapshotId } from "./brief-wire.js";
import { meetingConfig } from "./meeting-config.js";
import { validateMeetingOutput } from "./meeting-prep.js";
import type { MeetingOutput, MeetingTelemetry } from "./meeting-prep.js";

// The pinned model's context window bounds all input tokens, including hidden
// protocol overhead. Charge the full uncached rate and the full output cap.
const maxInputTokens = 1_047_576;
export const maxCallMicrousd = Math.ceil(
  maxInputTokens * meetingConfig.prices.input + meetingConfig.maxOutputTokens * meetingConfig.prices.output,
);
const leaseSeconds = 60;
const today = "(reserved_at >= date('now') OR state = 'running')";
const thisMonth = "(reserved_at >= date('now', 'start of month') OR state = 'running')";

type FinalState = "validated" | "abstained" | "failed" | "uncertain";
type JobState = FinalState | "approved" | "stale" | "running";
type Job = {
  id: string;
  state: JobState;
  certificate: string;
  engagement: AnalysisInput["engagement"];
  approved_by: string;
  approved_at: string;
  reserved_microusd: number;
  settled_microusd: number | null;
  outcome: string | null;
  lease_until: number | null;
  reserved_at: string | null;
  finished_at: string | null;
  reconciled_by: string | null;
  reconciled_at: string | null;
  reconciliation_note: string | null;
};
type Saved = {
  snapshot_id: string;
  wire_json: string;
  evidence_json: string;
  output_json: string;
  telemetry_json: string;
  generated_at: string;
};

/** A trusted deployment allowlist entry issued only after the release gate. */
export type AnalysisRelease = { id: string; version: AnalysisVersion };

function auditText(value: string) {
  if (!value.trim() || value.length > 500) throw new Error("Invalid analysis audit metadata");
  return value.trim();
}

export class AnalysisStore {
  constructor(private readonly db: D1Database) {}

  async approve(input: AnalysisInput, actor: string) {
    await this.db.prepare(`INSERT INTO analysis_jobs (id, certificate, engagement, material_hash, version_json, approved_by)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`)
      .bind(input.id, input.certificate, input.engagement, input.material, input.versionJson, auditText(actor)).run();
    return this.job(input.id);
  }

  job(id: string) {
    return this.db.prepare(`SELECT id, state, certificate, engagement, approved_by, approved_at,
      reserved_microusd, settled_microusd, outcome, lease_until, reserved_at, finished_at,
      reconciled_by, reconciled_at, reconciliation_note FROM analysis_jobs WHERE id = ?`).bind(id).first<Job>();
  }

  budget() {
    return this.db.prepare(`SELECT enabled, daily_microusd, monthly_microusd, max_running,
      (SELECT COUNT(*) FROM analysis_jobs WHERE state = 'running') AS running,
      (SELECT COALESCE(SUM(reserved_microusd), 0) FROM analysis_jobs
        WHERE settled_microusd IS NULL AND ${today}) AS daily_reserved,
      (SELECT COALESCE(SUM(settled_microusd), 0) FROM analysis_jobs WHERE ${today}) AS daily_settled,
      (SELECT COALESCE(SUM(reserved_microusd), 0) FROM analysis_jobs
        WHERE settled_microusd IS NULL AND ${thisMonth}) AS monthly_reserved,
      (SELECT COALESCE(SUM(settled_microusd), 0) FROM analysis_jobs WHERE ${thisMonth}) AS monthly_settled
      FROM analysis_policy WHERE id = 1`).first();
  }

  async markStale(id: string) {
    await this.db.prepare(`UPDATE analysis_jobs SET state = 'stale', outcome = 'input-changed',
      finished_at = CURRENT_TIMESTAMP WHERE id = ? AND state = 'approved'`).bind(id).run();
  }

  async recoverExpired() {
    const result = await this.db.prepare(`UPDATE analysis_jobs SET state = 'uncertain', outcome = 'lease-expired',
      finished_at = CURRENT_TIMESTAMP WHERE state = 'running' AND lease_until <= unixepoch()`).run();
    return result.meta.changes;
  }

  async abstain(input: AnalysisInput) {
    await this.db.prepare(`UPDATE analysis_jobs SET state = 'abstained', outcome = 'insufficient-evidence',
      finished_at = CURRENT_TIMESTAMP WHERE id = ? AND state = 'approved'`).bind(input.id).run();
  }

  async claim(input: AnalysisInput) {
    const token = crypto.randomUUID();
    const [claimed] = await this.db.batch([
      this.db.prepare(`UPDATE analysis_jobs
        SET state = 'running', claim_token = ?, lease_until = unixepoch() + ?,
          reserved_at = CURRENT_TIMESTAMP, reserved_microusd = ?
        WHERE id = ? AND state = 'approved' AND EXISTS (
          SELECT 1 FROM analysis_policy WHERE id = 1 AND enabled = 1
            AND (SELECT COUNT(*) FROM analysis_jobs WHERE state = 'running') < max_running
            AND ? + (SELECT COALESCE(SUM(COALESCE(settled_microusd, reserved_microusd)), 0)
              FROM analysis_jobs WHERE ${today}) <= daily_microusd
            AND ? + (SELECT COALESCE(SUM(COALESCE(settled_microusd, reserved_microusd)), 0)
              FROM analysis_jobs WHERE ${thisMonth}) <= monthly_microusd
        )`).bind(token, leaseSeconds, maxCallMicrousd, input.id, maxCallMicrousd, maxCallMicrousd),
      this.db.prepare(`INSERT INTO analysis_snapshots (job_id, snapshot_id, reporting_date, wire_json, evidence_json)
        SELECT id, ?, ?, ?, ? FROM analysis_jobs WHERE id = ? AND claim_token = ?`)
        .bind(input.snapshot, input.wire.quarters.at(-1)?.date ?? null, JSON.stringify(input.wire),
          input.evidence.serialized, input.id, token),
    ]);
    return claimed?.meta.changes === 1 ? token : null;
  }

  async dispatchDeadline(id: string, token: string) {
    const job = await this.db.prepare(`SELECT lease_until FROM analysis_jobs
      WHERE id = ? AND claim_token = ? AND state = 'running'
        AND lease_until * 1000 > unixepoch('subsec') * 1000 + ?
        AND EXISTS (SELECT 1 FROM analysis_policy WHERE id = 1 AND enabled = 1)`)
      .bind(id, token, meetingConfig.timeoutMs).first<{ lease_until: number }>();
    return job ? job.lease_until * 1000 : null;
  }

  async cancelBeforeDispatch(id: string, token: string) {
    await this.db.prepare(`UPDATE analysis_jobs SET state = 'failed', outcome = 'dispatch-denied',
      settled_microusd = 0, finished_at = CURRENT_TIMESTAMP
      WHERE id = ? AND claim_token = ? AND state = 'running' AND lease_until > unixepoch()`)
      .bind(id, token).run();
  }

  async finish(id: string, token: string, result: {
    state: FinalState; outcome: string; telemetry: MeetingTelemetry | null; output?: MeetingOutput;
  }) {
    const estimated = result.telemetry?.estimatedCostUsd;
    const settled = estimated == null ? null : Math.ceil(estimated * 1_000_000);
    const telemetry = result.telemetry ? JSON.stringify(result.telemetry) : null;
    const writes = [this.db.prepare(`UPDATE analysis_jobs SET state = ?, outcome = ?, telemetry_json = ?,
      settled_microusd = ?, finished_at = CURRENT_TIMESTAMP
      WHERE id = ? AND claim_token = ? AND state = 'running' AND lease_until > unixepoch()`)
      .bind(result.state, result.outcome, telemetry, settled, id, token)];
    if (result.state === "validated" && result.output?.status === "ready") {
      writes.push(this.db.prepare(`INSERT INTO analysis_artifacts (job_id, output_json)
        SELECT id, ? FROM analysis_jobs WHERE id = ? AND claim_token = ? AND state = 'validated'
        ON CONFLICT (job_id) DO NOTHING`).bind(JSON.stringify(result.output), id, token));
    }
    const [finished] = await this.db.batch(writes);
    return finished?.meta.changes === 1;
  }

  async reconcile(id: string, actualMicrousd: number, actor: string, note: string) {
    if (!Number.isSafeInteger(actualMicrousd) || actualMicrousd < 0) throw new Error("Invalid reconciled spend");
    const r = await this.db.prepare(`UPDATE analysis_jobs SET settled_microusd = ?, reconciled_by = ?,
      reconciliation_note = ?, reconciled_at = CURRENT_TIMESTAMP
      WHERE id = ? AND state IN ('uncertain', 'failed', 'validated', 'abstained')
        AND reserved_at IS NOT NULL AND settled_microusd IS NULL`)
      .bind(actualMicrousd, auditText(actor), auditText(note), id).run();
    return r.meta.changes === 1;
  }

  private async read(input: AnalysisInput, releaseId: string | null) {
    const saved = await this.db.prepare(`SELECT s.snapshot_id, s.wire_json, s.evidence_json,
        a.output_json, j.telemetry_json, a.generated_at
      FROM analysis_jobs j JOIN analysis_artifacts a ON a.job_id = j.id
        JOIN analysis_snapshots s ON s.job_id = j.id
      WHERE j.id = ? AND j.material_hash = ? AND j.version_json = ? AND j.state = 'validated'
        AND (? IS NULL OR (
          EXISTS (SELECT 1 FROM analysis_publication_decisions p
            WHERE p.job_id = j.id AND p.decision = 'approved' AND p.release_id = ?)
          AND NOT EXISTS (SELECT 1 FROM analysis_publication_decisions p WHERE p.job_id = j.id AND p.decision = 'revoked')
        ))`).bind(input.id, input.material, input.versionJson, releaseId, releaseId).first<Saved>();
    if (!saved) return null;
    const wire = JSON.parse(saved.wire_json) as AnalysisInput["wire"];
    const [raw, material] = await Promise.all([snapshotId(wire), materialHash(wire, saved.evidence_json)]);
    if (raw !== saved.snapshot_id || material !== input.material ||
        canonicalJson(JSON.parse(saved.evidence_json)) !== canonicalJson(JSON.parse(input.evidence.serialized))) return null;
    const output = validateMeetingOutput(JSON.parse(saved.output_json), input.evidence.ids);
    const telemetry = JSON.parse(saved.telemetry_json) as MeetingTelemetry;
    if (output.status !== "ready" || telemetry.mode !== input.mode || telemetry.modelCalls !== 1) return null;
    return { id: input.id, output, telemetry, generatedAt: saved.generated_at,
      frozenSnapshotId: raw, frozenBrief: wire };
  }

  lookupValidated(input: AnalysisInput) {
    return this.read(input, null);
  }

  lookupPublished(input: AnalysisInput, release: AnalysisRelease) {
    return this.isPublishable(input, release) ? this.read(input, release.id) : Promise.resolve(null);
  }

  private isPublishable(input: AnalysisInput, release: AnalysisRelease) {
    return Boolean(release.id.trim()) && input.mode === "live" && !input.wire.synthetic &&
      input.versionJson === canonicalJson({ ...release.version, mode: "live" });
  }

  async publish(input: AnalysisInput, release: AnalysisRelease, reviewer: string, reason: string) {
    if (!this.isPublishable(input, release)) return false;
    const actor = auditText(reviewer);
    if (!await this.lookupValidated(input)) return false;
    const result = await this.db.prepare(`INSERT INTO analysis_publication_decisions (job_id, decision, release_id, actor, reason)
      SELECT id, 'approved', ?, ?, ? FROM analysis_jobs WHERE id = ? AND approved_by <> ?
      ON CONFLICT (job_id, decision) DO NOTHING`)
      .bind(auditText(release.id), actor, auditText(reason), input.id, actor).run();
    return result.meta.changes === 1;
  }

  async revoke(id: string, actor: string, reason: string) {
    const result = await this.db.prepare(`INSERT INTO analysis_publication_decisions (job_id, decision, release_id, actor, reason)
      SELECT job_id, 'revoked', release_id, ?, ? FROM analysis_publication_decisions
      WHERE job_id = ? AND decision = 'approved'
      ON CONFLICT (job_id, decision) DO NOTHING`).bind(auditText(actor), auditText(reason), id).run();
    return result.meta.changes === 1;
  }
}
