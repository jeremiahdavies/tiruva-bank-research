import assert from "node:assert/strict";
import test from "node:test";
import { loadFixture } from "../src/fixtures.js";
import { meetingConfig } from "../src/meeting-config.js";
import { createOpenAiProvider } from "../src/openai.js";
import { createApi } from "../src/worker.js";
import type { BriefResponse, MeetingResponse } from "../src/worker.js";
import type { MeetingOutput } from "../src/meeting-prep.js";
import type { Engagement } from "../src/signal-config.js";

const origin = "https://local.example";
const usage = { input_tokens: 2000, input_tokens_details: { cached_tokens: 500 }, output_tokens: 750 };
const ready = (ids: string[]): MeetingOutput => ({
  status: "ready", reason: "none", explanations: [], documentRequests: [], furtherResearch: [],
  managementQuestions: [{ text: "How did the bank use advances to fund the reported loan and deposit movements?", evidence_ids: ids }],
});
const completed = (text: string) => Response.json({
  status: "completed", usage, output: [{ role: "assistant", type: "message", content: [{ type: "output_text", text }] }],
});

async function scenario(send?: typeof fetch, fixture = "3389") {
  const { snapshot, certificate } = await loadFixture(fixture);
  const source = {
    snapshot,
    async searchActiveBanks() { throw new Error("Unexpected search"); },
    async loadBank(cert: string) { assert.equal(cert, certificate); return this.snapshot; },
  };
  const api = createApi(source, send && { ...createOpenAiProvider("test-secret", send), mode: "mocked" });
  const get = async () => await (await api.fetch(new Request(`${origin}/api/brief?cert=${certificate}`))).json() as BriefResponse;
  const brief = await get();
  const post = (engagement: Engagement = "general-discovery", id = brief.snapshotId, from = origin) =>
    api.fetch(new Request(`${origin}/api/meeting-prep?cert=${certificate}&engagement=${engagement}&snapshot=${id}`,
      { method: "POST", headers: { Origin: from } }));
  return { brief, post, source, get };
}

type ModelRequest = { input: string; model: string; store: boolean; max_output_tokens: number; instructions: string;
  text: { format: { strict: boolean; type: string; schema: { $defs: { evidence_id: { enum: string[] } } } } } };

function modelRequest(init: RequestInit | undefined): ModelRequest {
  const body = init?.body;
  assert.ok(typeof body === "string");
  return JSON.parse(body) as ModelRequest;
}

function evidence(input: string) {
  return (JSON.parse(input) as { evidence: { id: string; value: number }[] }).evidence;
}

test("one structured Responses call per action uses pinned templates and exact evidence, recording usage and cost", async () => {
  const prompts: string[] = [];
  const { brief, post, source } = await scenario(async (url, init) => {
    assert.equal(String(url), "https://api.openai.com/v1/responses");
    assert.equal(init?.method, "POST");
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer test-secret");
    const req = modelRequest(init);
    assert.equal(req.model, meetingConfig.model);
    assert.equal(req.store, false);
    assert.equal(req.max_output_tokens, 2200);
    assert.equal(req.text.format.type, "json_schema");
    assert.equal(req.text.format.strict, true);
    assert.deepEqual(req.text.format.schema.$defs.evidence_id.enum, evidence(req.input).map(fact => fact.id));
    assert.ok(!req.input.includes("test-secret"));
    assert.ok(evidence(req.input).length <= 120);
    prompts.push(req.instructions);
    return completed(JSON.stringify(ready(evidence(req.input).slice(0, 2).map(f => f.id))));
  });
  source.snapshot = { ...source.snapshot,
    financials: { ...source.snapshot.financials, source: { ...source.snapshot.financials.source, retrievedAt: "2030-01-01T00:00:00Z" } } };
  assert.equal(brief.meetingPrepMode, "mocked");
  for (const engagement of ["general-discovery", "credit-risk-review"] as const) {
    const response = await post(engagement);
    assert.equal(response.status, 200);
    const data = await response.json() as MeetingResponse;
    assert.equal(data.snapshotId, brief.snapshotId);
    assert.equal(data.engagement, engagement);
    assert.equal(data.output.status, "ready");
    assert.equal(data.telemetry.modelCalls, 1);
    assert.equal(data.telemetry.estimatedCostUsd, 0.00185);
    assert.deepEqual(data.telemetry.usage, { inputTokens: 2000, cachedInputTokens: 500, outputTokens: 750 });
    const ids = new Set(brief.quarters.flatMap(q => Object.values(q.facts).map(f => f.id)));
    assert.ok(data.output.managementQuestions[0]?.evidence_ids.every(id => ids.has(id)));
  }
  assert.equal(prompts.length, 2);
  assert.match(prompts[0] ?? "", /operating, funding, growth or capital/);
  assert.match(prompts[1] ?? "", /asset quality or portfolio movements/);
});

test("missing and stale snapshots, cross-origin calls, and unconfigured provider do not call the model", async () => {
  let calls = 0;
  const { brief, source, post, get } = await scenario(async () => { calls++; return completed(""); });
  assert.equal((await post("general-discovery", "invalid")).status, 400);
  assert.equal((await post("general-discovery", brief.snapshotId, "https://foreign.example")).status, 403);
  const rows = source.snapshot.financials.rows.map(row => row.REPDTE === "20260930" ? { ...row, ASSET: 1300000 } : row);
  source.snapshot = { ...source.snapshot, financials: { ...source.snapshot.financials, rows } };
  const stale = await post();
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).error.code, "stale");
  assert.notEqual((await get()).snapshotId, brief.snapshotId);
  assert.equal(calls, 0);
  const unconfigured = await scenario();
  assert.equal(unconfigured.brief.meetingPrepMode, "unconfigured");
  assert.equal((await unconfigured.post()).status, 503);
});

test("V3 supplies matched endpoints and specific instructions for reviewed grounding failures", async () => {
  type Pack = { entityScope: string; evidence: { id: string; date: string; basis: string }[]; developments: {
    lead: SignalEvidence; related: SignalEvidence[];
  }[] };
  type SignalEvidence = { from: string; to: string; changes: { basis: string; endpoint_ids: string[] }[] };
  for (const fixture of ["3389", "58281", "18053", "3510"]) {
    const { post } = await scenario(async (_url, init) => {
      const { input, instructions } = modelRequest(init);
      const pack = JSON.parse(input) as Pack;
      assert.equal(pack.entityScope, "FDIC-insured bank");
      const facts = new Map(pack.evidence.map(fact => [fact.id, fact]));
      for (const signal of pack.developments.flatMap(group => [group.lead, ...group.related])) {
        for (const change of signal.changes) {
          const endpoints = change.endpoint_ids.map(id => facts.get(id));
          assert.deepEqual(endpoints.map(fact => fact?.date), [signal.from, signal.to]);
          assert.deepEqual(endpoints.map(fact => fact?.basis), [change.basis, change.basis]);
        }
      }
      // Uncited funding, mixed-period claims, presumed underwriting, credit coverage and asset/funding confusion.
      assert.match(instructions, /item's own citations.*every factual premise/);
      assert.match(instructions, /both endpoints.*align periods and reporting bases/);
      assert.match(instructions, /undocumented policy, decision, cause or action ask whether/);
      assert.match(instructions, /noncurrent denominator.*leave adequacy open/);
      assert.match(instructions, /loans \(assets\) distinct from funding sources/);
      assert.match(instructions, /steady, accelerating, temporary or concurrent/);
      return completed(JSON.stringify(ready([pack.evidence[0]?.id ?? ""])));
    }, fixture);
    assert.equal((await post("general-discovery")).status, 200);
    assert.equal((await post("credit-risk-review")).status, 200);
  }
});

test("sparse data abstains for both templates with zero calls and zero estimated cost", async () => {
  const { post } = await scenario(async () => { assert.fail("Provider should not be called"); }, "sparse");
  for (const engagement of ["general-discovery", "credit-risk-review"] as const) {
    const response = await post(engagement);
    assert.equal(response.status, 200);
    const data = await response.json() as MeetingResponse;
    assert.equal(data.output.status, "abstain");
    assert.equal(data.telemetry.modelCalls, 0);
    assert.equal(data.telemetry.estimatedCostUsd, 0);
  }
});

test("the Worker accepts a valid structured model abstention and reports the paid call", async () => {
  const { post } = await scenario(async () => completed(JSON.stringify({
    ...ready([]), managementQuestions: [], status: "abstain", reason: "insufficient_evidence",
  })));
  const response = await post();
  assert.equal(response.status, 200);
  const data = await response.json() as MeetingResponse;
  assert.equal(data.output.status, "abstain");
  assert.equal(data.telemetry.modelCalls, 1);
});

test("invalid or out-of-scope evidence, malformed payloads, and unsafe claims fail closed", async () => {
  const cases = [
    { code: "invalid-evidence", output: () => JSON.stringify(ready(["3510:20260930:assets"])) },
    { code: "invalid-evidence", output: () => JSON.stringify(ready(["3389:20260930:nimYtd"])) },
    { code: "invalid-output", output: () => "{ not JSON" },
    { code: "invalid-output", output: () => JSON.stringify({ status: "ready", unexpected: [] }) },
    { code: "invalid-output", output: (ids: string[]) => JSON.stringify({ ...ready(ids), managementQuestions: [
      { text: "Why did the noncompliant bank lose 50 million dollars?", evidence_ids: ids },
    ] }) },
    { code: "invalid-output", output: (ids: string[]) => JSON.stringify({ ...ready(ids), managementQuestions: Array(6).fill(ready(ids).managementQuestions[0]) }) },
  ];
  for (const item of cases) {
    let calls = 0;
    const { post, get } = await scenario(async (_url, init) => {
      calls++;
      return completed(item.output([evidence(modelRequest(init).input)[0]?.id ?? ""]));
    });
    const result = await post();
    assert.equal(result.status, 502);
    const body = await result.json();
    assert.equal(body.error.code, item.code);
    assert.equal(body.output, undefined);
    assert.equal((await get()).institution.certificate, "3389");
    assert.equal(calls, 1);
  }
});

test("provider HTTP errors, refusal, incomplete responses and timeout return factual-only errors without retry", async t => {
  const cases = [
    () => new Response(null, { status: 429 }),
    () => Response.json({ status: "incomplete", usage }),
    () => Response.json({ status: "completed", usage, output: [{ type: "message", role: "assistant", content: [
      { type: "refusal", refusal: "Provider refusal" },
    ] }] }),
  ];
  for (const respond of cases) {
    let calls = 0;
    const { post } = await scenario(async () => { calls++; return respond(); });
    assert.equal((await post()).status, 502);
    assert.equal(calls, 1);
  }
  t.mock.method(AbortSignal, "timeout", () => AbortSignal.abort());
  let calls = 0;
  const { post } = await scenario(async (_url, init) => {
    calls++;
    assert.equal(init?.signal?.aborted, true);
    throw init?.signal?.reason;
  });
  const response = await post();
  assert.equal(response.status, 504);
  assert.equal((await response.json()).error.code, "timeout");
  assert.equal(calls, 1);
});
