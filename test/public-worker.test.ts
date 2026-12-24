import assert from "node:assert/strict";
import test from "node:test";
import { BankFindError } from "../src/bankfind.js";
import { loadFixture } from "../src/fixtures.js";
import { createPublicApi } from "../src/public-worker.js";
import { createApi } from "../src/worker.js";
import type { BriefResponse, MeetingResponse } from "../src/worker.js";

const request = (path: string, init?: RequestInit) => new Request(`https://portfolio.example/api/${path}`, init);
const unusedSource = {
  async searchActiveBanks() { throw new Error("Unexpected institution search"); },
  async loadBank() { throw new Error("Unexpected brief lookup"); },
};
const allow = { FDIC_LIMIT: { async limit() { return { success: true }; } } };

test("the public worker blocks generation before processing any request or consulting bindings", async () => {
  let called = false;
  const env = { OPENAI_API_KEY: "test-value-ignored", FDIC_LIMIT: { async limit() { called = true; throw new Error("Unexpected limiter"); } } };
  for (const method of ["GET", "POST"]) {
    const response = await createPublicApi(unusedSource).fetch(request("meeting-prep?cert=3389", { method }), env);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, "recorded-only");
  }
  assert.equal(called, false);
});

test("public FDIC routes limit by connecting address and report limiter and upstream failures", async () => {
  let upstream = 0;
  const api = createPublicApi({
    ...unusedSource,
    async searchActiveBanks() { upstream++; throw new BankFindError("transport", "Simulated FDIC outage."); },
  });
  const lookup = request("banks?q=PointBank", { headers: { "CF-Connecting-IP": "192.0.2.2", "X-Forwarded-For": "192.0.2.3" } });
  const blocked = await api.fetch(lookup, { FDIC_LIMIT: { async limit({ key }) {
    assert.equal(key, "192.0.2.2");
    return { success: false };
  } } });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers.get("Retry-After"), "60");
  assert.equal((await api.fetch(lookup, {})).status, 503);
  assert.equal((await api.fetch(lookup, { FDIC_LIMIT: { async limit() { throw new Error("Down"); } } })).status, 503);
  assert.equal(upstream, 0);
  assert.equal((await api.fetch(lookup, allow)).status, 502);
  assert.equal(upstream, 1);
});

test("the recorded catalog can only serve revalidated output on its frozen factual snapshot", async () => {
  const { snapshot, certificate } = await loadFixture("3389");
  const source = { ...unusedSource, async loadBank() { return snapshot; } };
  const path = (endpoint: string) => request(`${endpoint}?cert=${certificate}`);
  const privateApi = createApi(source, { mode: "mocked", async generate(_pack, _engagement, _signal, evidenceIds) {
    return { text: JSON.stringify({
      status: "ready", reason: "none", explanations: [], documentRequests: [], furtherResearch: [],
      managementQuestions: [{ text: "What factors account for the change in these balances?", evidence_ids: [evidenceIds[0]] }],
    }), usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 }, status: "completed" };
  } });
  const brief = await (await privateApi.fetch(path("brief"))).json() as BriefResponse;
  const response = await privateApi.fetch(request(`meeting-prep?cert=${certificate}&snapshot=${brief.snapshotId}&engagement=general-discovery`, { method: "POST" }));
  assert.equal(response.status, 200);
  const simulation = await response.json() as MeetingResponse;
  const recording: MeetingResponse = { ...simulation, telemetry: { ...simulation.telemetry, mode: "live" } };
  const entry = { certificate, snapshot, recordings: [recording] };
  const api = createPublicApi(source, [entry]);
  const current = await (await api.fetch(path("brief"), allow)).json() as BriefResponse;
  assert.equal(current.meetingPrepMode, "public");
  assert.equal(current.recordedMeetingPrep, undefined);
  const publicDemo = await api.fetch(path("examples"), {});
  assert.equal(publicDemo.status, 200);
  const saved = await publicDemo.json() as BriefResponse;
  assert.equal(saved.meetingPrepMode, "recorded");
  assert.equal(saved.snapshotId, brief.snapshotId);
  assert.deepEqual(saved.recordedMeetingPrep?.["general-discovery"], recording);
  assert.deepEqual((await (await createPublicApi(source, []).fetch(request("examples"), {})).json()).examples, []);
  const wrongEvidence = structuredClone(recording);
  wrongEvidence.output.managementQuestions[0]!.evidence_ids = ["3510:20260930:assets"];
  for (const invalid of [simulation, wrongEvidence, { ...recording, snapshotId: "wrong-hash" }]) {
    const invalidApi = createPublicApi(source, [{ ...entry, recordings: [invalid] }]);
    assert.equal((await invalidApi.fetch(path("examples"), {})).status, 503);
  }
});
