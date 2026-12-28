import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import test from "node:test";
import type { TestContext } from "node:test";
import { Miniflare } from "miniflare";
import { AnalysisError, executeApprovedAnalysis } from "../src/analysis-execution.js";
import { analysisVersion, prepareAnalysis } from "../src/analysis-input.js";
import { AnalysisStore, maxCallMicrousd } from "../src/analysis-store.js";
import type { Snapshot } from "../src/bankfind.js";
import { buildBrief } from "../src/brief.js";
import { toWire } from "../src/brief-wire.js";
import { loadFixture } from "../src/fixtures.js";
import { MeetingError } from "../src/meeting-prep.js";
import type { MeetingProvider, ProviderResult } from "../src/meeting-prep.js";
import { createPublicApi } from "../src/public-worker.js";
import { createApi } from "../src/worker.js";
import type { MeetingResponse } from "../src/worker.js";
import type { Engagement } from "../src/signal-config.js";

const general = "general-discovery";
const credit = "credit-risk-review";
const signal = () => new AbortController().signal;
const approved = "owner";
const reviewer = "independent-practitioner";
const usage = { inputTokens: 2000, outputTokens: 750, cachedInputTokens: 500 };
const response = (id: string): ProviderResult => ({
  status: "completed", usage, text: JSON.stringify({
    status: "ready", reason: "none", explanations: [], documentRequests: [], furtherResearch: [],
    managementQuestions: [{ text: "What explains the reported change in this measure?", evidence_ids: [id] }],
  }),
});

async function input(cert = "3389", engagement: Engagement = general, mode: MeetingProvider["mode"] = "mocked") {
  const { snapshot, certificate } = await loadFixture(cert);
  const brief = buildBrief(snapshot, certificate);
  return prepareAnalysis(brief, toWire(brief), engagement, mode);
}

async function localDatabase(t: TestContext) {
  const parent = new URL("../../.analysis-local/", import.meta.url);
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(new URL("test-", parent).pathname);
  let runtime: Miniflare | undefined;
  t.after(async () => { await runtime?.dispose(); await rm(root, { recursive: true, force: true }); });
  const start = async () => {
    await runtime?.dispose();
    runtime = new Miniflare({
      resourcePersistencePath: root,
      workers: [{ config: {
        name: "analysis-test", compatibilityDate: "2026-12-21",
        env: { ANALYSIS_DB: { type: "d1", id: "test-db" } },
        manifest: { mainModule: "worker.js", modules: {
          "worker.js": { type: "esm", contents: "export default { fetch: () => new Response() };" },
        } },
      } }],
    });
    return runtime.getD1Database("ANALYSIS_DB");
  };
  const db = await start();
  const migration = await readFile(new URL("../../migrations/0001_analysis.sql", import.meta.url), "utf8");
  await db.batch(migration.split(";").map(sql => sql.trim()).filter(Boolean).map(sql => db.prepare(sql)));
  const policy = (daily: number, monthly: number, running: number) => db.prepare(`UPDATE analysis_policy
    SET enabled = 1, daily_microusd = ?, monthly_microusd = ?, max_running = ?`).bind(daily, monthly, running).run();
  return { db, store: new AnalysisStore(db), policy, restart: start };
}

const analysisError = (code: AnalysisError["code"]) =>
  (error: unknown) => error instanceof AnalysisError && error.code === code;

test("Analysis identity canonicalizes ordering and source churn while binding material inputs", async () => {
  const { snapshot, certificate } = await loadFixture("3389");
  const brief = buildBrief(snapshot, certificate);
  const wire = toWire(brief);
  const base = await prepareAnalysis(brief, wire, general, "mocked");
  const reordered = Object.fromEntries(Object.entries(wire).reverse()) as typeof wire;
  const reorderedResult = await prepareAnalysis(brief, reordered, general, "mocked");
  assert.equal(reorderedResult.id, base.id);
  assert.notEqual(reorderedResult.snapshot, base.snapshot);
  const churn = (source: Snapshot["financials"]["source"]) => ({ ...source, index: "later-index", retrievedAt: "2027-01-01T00:00:00Z" });
  const churned = buildBrief({ institutions: { ...snapshot.institutions, source: churn(snapshot.institutions.source) },
    financials: { ...snapshot.financials, source: churn(snapshot.financials.source) } }, certificate);
  const equivalent = await prepareAnalysis(churned, toWire(churned), general, "mocked");
  assert.equal(equivalent.id, base.id);
  assert.notEqual(equivalent.snapshot, base.snapshot);

  const latest = wire.quarters.at(-1)!;
  const assets = latest.facts.assets!;
  const changes = [
    { ...wire, institution: { ...wire.institution, bankRssd: "123" } },
    { ...wire, financialSource: { ...wire.financialSource, url: "https://different.example/" } },
    { ...wire, quarters: [...wire.quarters.slice(0, -1), { ...latest, date: "20261231" }] },
    { ...wire, developments: { ...wire.developments, rankings: {
      ...wire.developments.rankings, [general]: [...wire.developments.rankings[general]].reverse(),
    } } },
    ...[{ value: 0 }, { status: "missing" as const }, { unit: "percent" as const }, { basis: "year-to-date" as const }]
      .map(change => ({ ...wire, quarters: [...wire.quarters.slice(0, -1), {
        ...latest, facts: { ...latest.facts, assets: { ...assets, ...change } },
      }] })),
  ];
  for (const changed of changes) {
    assert.notEqual((await prepareAnalysis(brief, changed as typeof wire, general, "mocked")).id, base.id);
  }
  assert.notEqual((await prepareAnalysis(brief, wire, credit, "mocked")).id, base.id);
  assert.notEqual((await prepareAnalysis(brief, wire, general, "live")).id, base.id);
  for (const key of Object.keys(analysisVersion)) {
    const version = { ...analysisVersion, [key]: "new-version" };
    assert.notEqual((await prepareAnalysis(brief, wire, general, "mocked", version)).id, base.id);
  }
  const revise = (key: string, value: unknown) => buildBrief({ ...snapshot, financials: {
    ...snapshot.financials, rows: snapshot.financials.rows.map(row => row.REPDTE === latest.date ? { ...row, [key]: value } : row),
  } }, certificate);
  for (const revision of [revise("ASSET", 1163634), revise("REPDTE", "20261231")]) {
    assert.notEqual((await prepareAnalysis(revision, toWire(revision), general, "mocked")).id, base.id);
  }
});

test("Private request requires approval and one durable claim, then reuses validated original provenance after restart",
  { timeout: 30_000 }, async t => {
  const { store, policy, restart } = await localDatabase(t);
  const { snapshot, certificate } = await loadFixture("3389");
  let current = snapshot;
  let calls = 0;
  let started!: () => void;
  let releaseCall!: () => void;
  const startedCall = new Promise<void>(resolve => { started = resolve; });
  const hold = new Promise<void>(resolve => { releaseCall = resolve; });
  const provider: MeetingProvider = { mode: "mocked", async generate(_pack, _engagement, _signal, ids) {
    calls++;
    started();
    await hold;
    return response(ids[0]!);
  } };
  const source = { async loadBank() { return current; }, async searchActiveBanks() { throw new Error("unused"); } };
  const makeApi = (analysis: AnalysisStore) => createApi(source, provider, { analysis });
  const post = (id: string) => new Request(`https://local.example/api/meeting-prep?cert=${certificate}&engagement=${general}&snapshot=${id}`,
    { method: "POST" });
  const initial = await input();
  const api = makeApi(store);
  assert.equal((await api.fetch(post(initial.snapshot))).status, 409);
  await store.approve(initial, approved);
  assert.equal((await store.approve(initial, "other-owner"))?.approved_by, approved);
  assert.equal((await api.fetch(post(initial.snapshot))).status, 429);
  assert.equal(calls, 0);
  await policy(maxCallMicrousd, maxCallMicrousd, 2);
  const first = api.fetch(post(initial.snapshot));
  await startedCall;
  try {
    assert.equal((await api.fetch(post(initial.snapshot))).status, 409);
    assert.equal(calls, 1);
  } finally {
    releaseCall();
  }
  const firstResponse = await first;
  assert.equal(firstResponse.status, 200);
  const generated = await firstResponse.json() as MeetingResponse;
  assert.equal(generated.telemetry.modelCalls, 1);
  assert.equal(generated.analysis?.reused, false);

  const restarted = new AnalysisStore(await restart());
  current = { ...snapshot, financials: { ...snapshot.financials, source: {
    ...snapshot.financials.source, index: "reindexed", retrievedAt: "2027-01-01T00:00:00Z",
  } } };
  const updated = buildBrief(current, certificate);
  const equivalent = await prepareAnalysis(updated, toWire(updated), general, "mocked");
  assert.equal((await makeApi(restarted).fetch(post(initial.snapshot))).status, 409);
  const cachedResponse = await makeApi(restarted).fetch(post(equivalent.snapshot));
  assert.equal(cachedResponse.status, 200);
  const cached = await cachedResponse.json() as MeetingResponse;
  assert.deepEqual(cached.output, generated.output);
  assert.equal(cached.telemetry.modelCalls, 0);
  assert.equal(cached.snapshotId, equivalent.snapshot);
  assert.equal(cached.analysis?.frozenSnapshotId, initial.snapshot);
  assert.equal(cached.analysis?.reused, true);
  assert.equal((await restarted.lookupValidated(equivalent))?.frozenBrief.financialSource.index,
    snapshot.financials.source.index);
  assert.equal(calls, 1);
});

test("Daily, monthly and in-flight limits atomically admit only one of two different jobs", async t => {
  const jobs = await Promise.all([input(), input("18053", credit)]);
  for (const [name, daily, monthly, running] of [
    ["daily", maxCallMicrousd, 2 * maxCallMicrousd, 2],
    ["monthly", 2 * maxCallMicrousd, maxCallMicrousd, 2],
    ["in-flight", 2 * maxCallMicrousd, 2 * maxCallMicrousd, 1],
  ] as const) {
    await t.test(name, async t => {
      const { store, policy } = await localDatabase(t);
      await Promise.all(jobs.map(job => store.approve(job, approved)));
      await policy(daily, monthly, running);
      const claims = await Promise.all(jobs.map(job => store.claim(job)));
      assert.equal(claims.filter(Boolean).length, 1);
      assert.equal((await store.budget())?.daily_reserved, maxCallMicrousd);
      assert.equal((await store.budget())?.monthly_reserved, maxCallMicrousd);
    });
  }
});

test("Delayed dispatch never calls the provider and expiry preserves conservative accounting", async t => {
  const provider: MeetingProvider = { mode: "mocked", async generate() { assert.fail("Provider must not run"); } };
  const job = await input();
  await t.test("dispatch check response arrives too late for the provider deadline", async t => {
    const { store, policy } = await localDatabase(t);
    await store.approve(job, approved);
    await policy(maxCallMicrousd, maxCallMicrousd, 1);
    const dispatchDeadline = store.dispatchDeadline.bind(store);
    t.mock.method(store, "dispatchDeadline", async (id: string, token: string) => {
      assert.equal(await dispatchDeadline(id, "wrong-token"), null);
      const deadline = await dispatchDeadline(id, token);
      assert.ok(deadline);
      // Advance only the executor's wall clock after D1 has returned its answer.
      t.mock.method(Date, "now", () => deadline - 1);
      return deadline;
    });
    await assert.rejects(executeApprovedAnalysis(store, job.id, job, provider, signal()), analysisError("dispatch-denied"));
    t.mock.restoreAll();
    assert.equal((await store.job(job.id))?.state, "failed");
    assert.equal((await store.job(job.id))?.settled_microusd, 0);
    assert.equal((await store.budget())?.daily_reserved, 0);
    assert.equal(await store.claim(job), null);
  });
  await t.test("claim expires in D1 before dispatch", async t => {
    const { db, store, policy } = await localDatabase(t);
    await store.approve(job, approved);
    await policy(maxCallMicrousd, maxCallMicrousd, 1);
    const claim = store.claim.bind(store);
    t.mock.method(store, "claim", async () => {
      const token = await claim(job);
      assert.ok(token);
      await db.prepare("UPDATE analysis_jobs SET lease_until = unixepoch() - 1 WHERE id = ?").bind(job.id).run();
      return token;
    });
    await assert.rejects(executeApprovedAnalysis(store, job.id, job, provider, signal()), analysisError("dispatch-denied"));
    t.mock.restoreAll();
    const audit = await store.job(job.id);
    assert.equal(audit?.state, "uncertain");
    assert.equal(audit?.outcome, "lease-expired");
    assert.equal((await store.budget())?.daily_reserved, maxCallMicrousd);
    assert.equal(await store.claim(job), null);
  });
});

test("Expired reservations survive restart, require reconciliation, and never retry", async t => {
  const { db, store, policy, restart } = await localDatabase(t);
  const first = await input();
  const next = await input("18053", credit);
  await policy(maxCallMicrousd, maxCallMicrousd, 1);
  await store.approve(first, approved);
  await store.approve(next, approved);
  const token = await store.claim(first);
  assert.ok(token);
  await db.prepare("UPDATE analysis_jobs SET lease_until = unixepoch() - 1 WHERE id = ?").bind(first.id).run();
  assert.equal(await store.finish(first.id, token, { state: "failed", outcome: "late", telemetry: null }), false);
  const restarted = new AnalysisStore(await restart());
  assert.equal(await restarted.recoverExpired(), 1);
  assert.equal((await restarted.job(first.id))?.state, "uncertain");
  assert.equal(await restarted.claim(next), null);
  assert.equal(await restarted.claim(first), null);
  assert.equal(await restarted.reconcile(first.id, 0, approved, "Verified zero spend with provider"), true);
  assert.equal(await restarted.reconcile(first.id, 0, approved, "Duplicate"), false);
  const audit = await restarted.job(first.id);
  assert.equal(audit?.reconciled_by, approved);
  assert.equal(audit?.reconciliation_note, "Verified zero spend with provider");
  assert.ok(audit?.reconciled_at);
  assert.ok(await restarted.claim(next));
  assert.equal(await restarted.claim(first), null);
});

test("Execution rechecks approvals, records safe outcomes and never saves failed or abstained artifacts", async t => {
  const { store, policy } = await localDatabase(t);
  await policy(10 * maxCallMicrousd, 10 * maxCallMicrousd, 1);
  const initial = await input("3510", general);
  await store.approve(initial, approved);
  const changed = await prepareAnalysis(
    buildBrief((await loadFixture("3510")).snapshot, "3510"), initial.wire, general, "mocked",
    { ...analysisVersion, schema: "changed" },
  );
  const unborn: MeetingProvider = { mode: "mocked", async generate() { assert.fail("Unexpected provider call"); } };
  await assert.rejects(executeApprovedAnalysis(store, initial.id, changed, unborn, signal()), analysisError("stale"));
  assert.equal((await store.job(initial.id))?.state, "stale");

  const sparse = await input("sparse");
  await store.approve(sparse, approved);
  assert.equal((await executeApprovedAnalysis(store, sparse.id, sparse, unborn, signal())).output.status, "abstain");
  assert.equal((await store.job(sparse.id))?.reserved_microusd, 0);

  const cases = [
    { cert: "3389", error: "timeout", state: "uncertain", generate: async () => { throw new MeetingError("timeout", "simulated"); } },
    { cert: "18053", error: "invalid-evidence", state: "failed", generate: async () => response("outside-pack") },
    { cert: "58281", error: "invalid-output", state: "failed", generate: async () => ({ ...response(""), text: "{}" }) },
    { cert: "3510", error: "provider", state: "failed", generate: async () => ({ ...response(""), status: "incomplete" as const }) },
  ] as const;
  for (const row of cases) {
    const job = await input(row.cert, credit);
    await store.approve(job, approved);
    await assert.rejects(executeApprovedAnalysis(store, job.id, job, { mode: "mocked", generate: row.generate }, signal()),
      (error: unknown) => error instanceof MeetingError && error.code === row.error);
    const audit = await store.job(job.id);
    assert.equal(audit?.state, row.state);
    assert.equal(audit?.settled_microusd, row.state === "uncertain" ? null : 1850);
    assert.equal(await store.lookupValidated(job), null);
    await assert.rejects(executeApprovedAnalysis(store, job.id, job, unborn, signal()), analysisError("already-attempted"));
  }
  const abstained = await input("18053", general);
  await store.approve(abstained, approved);
  const abstaining: MeetingProvider = { mode: "mocked", async generate() {
    return { ...response(""), text: JSON.stringify({ status: "abstain", reason: "insufficient_evidence",
      explanations: [], documentRequests: [], furtherResearch: [], managementQuestions: [] }) };
  } };
  const result = await executeApprovedAnalysis(store, abstained.id, abstained, abstaining, signal());
  assert.equal(result.output.status, "abstain");
  assert.equal((await store.job(abstained.id))?.settled_microusd, 1850);
  assert.equal(await store.lookupValidated(abstained), null);
});

test("Publication requires an independent decision and current live version, and revocation takes effect immediately", async t => {
  const { store, policy } = await localDatabase(t);
  await policy(2 * maxCallMicrousd, 2 * maxCallMicrousd, 1);
  const release = { id: "fixture-release", version: analysisVersion };
  // Simulate the live adapter's marker with an in-process response. No network provider is used.
  const fakeLive: MeetingProvider = { mode: "live", async generate(_pack, _engagement, _signal, ids) {
    return response(ids[0]!);
  } };
  const live = await input("3389", general, "live");
  await store.approve(live, approved);
  await executeApprovedAnalysis(store, live.id, live, fakeLive, signal());
  assert.equal(await store.lookupPublished(live, release), null);
  assert.equal(await store.publish(live, release, approved, "Same actor"), false);
  assert.equal(await store.publish(live, { ...release, version: { ...analysisVersion, prompt: "other" } }, reviewer, "Wrong version"), false);
  assert.equal(await store.publish(live, release, reviewer, "Practitioner reviewed the frozen evidence"), true);
  assert.equal((await store.lookupPublished(live, release))?.frozenSnapshotId, live.snapshot);
  assert.equal(await store.lookupPublished(live, { ...release, id: "other-release" }), null);
  assert.equal(await store.lookupPublished(await input("3389", credit, "live"), release), null);
  const mock = await input();
  await store.approve(mock, approved);
  await executeApprovedAnalysis(store, mock.id, mock, { ...fakeLive, mode: "mocked" }, signal());
  assert.equal(await store.publish(mock, release, reviewer, "Mock provenance"), false);
  assert.equal(await store.lookupPublished(mock, release), null);
  const { snapshot } = await loadFixture("3389");
  const amended = buildBrief({ ...snapshot, financials: { ...snapshot.financials,
    rows: snapshot.financials.rows.map(row => row.REPDTE === "20260930" ? { ...row, ASSET: 1200000 } : row),
  } }, live.certificate);
  const changed = await prepareAnalysis(amended, toWire(amended), general, "live");
  assert.equal(await store.lookupPublished(changed, release), null);
  assert.equal(await store.revoke(live.id, reviewer, "Withdrawn after review"), true);
  assert.equal(await store.lookupPublished(live, release), null);
  assert.ok(await store.lookupValidated(live));
  assert.equal(await store.publish(live, release, reviewer, "Do not undo revocation"), false);
});

test("Unavailable D1 stops managed generation while factual public and private routes remain independent", async t => {
  const { db } = await localDatabase(t);
  await db.prepare("DROP TABLE analysis_publication_decisions").run();
  await db.prepare("ALTER TABLE analysis_jobs RENAME TO unavailable_jobs").run();
  const broken = new AnalysisStore(db);
  const { snapshot, certificate } = await loadFixture("3389");
  const current = await input();
  const source = { async loadBank() { return snapshot; }, async searchActiveBanks() { throw new Error("unused"); } };
  const privateApi = createApi(source, { mode: "mocked", async generate() { assert.fail("Unexpected provider call"); } },
    { analysis: broken });
  const brief = new Request(`https://local.example/api/brief?cert=${certificate}`);
  const prep = new Request(`https://local.example/api/meeting-prep?cert=${certificate}&engagement=${general}&snapshot=${current.snapshot}`,
    { method: "POST" });
  assert.equal((await privateApi.fetch(prep)).status, 503);
  assert.equal((await privateApi.fetch(brief)).status, 200);
  const publicApi = createPublicApi(source);
  const env = { FDIC_LIMIT: { async limit() { return { success: true }; } } };
  assert.equal((await publicApi.fetch(prep, env)).status, 403);
  assert.equal((await publicApi.fetch(brief, env)).status, 200);
});
