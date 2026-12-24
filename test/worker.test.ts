import assert from "node:assert/strict";
import test from "node:test";
import { BankFindError } from "../src/bankfind.js";
import { createApi } from "../src/worker.js";
import type { BriefResponse } from "../src/worker.js";
import { loadFixture } from "../src/fixtures.js";

const request = (route: string, init?: RequestInit) => new Request(`https://local.example${route}`, init);

test("Worker serializes the engine's five quarters, field inputs, and unavailable comparisons", async () => {
  const { snapshot, certificate } = await loadFixture("58281");
  const api = createApi({
    async searchActiveBanks() { throw new Error("Unexpected search"); },
    async loadBank(cert) {
      assert.equal(cert, certificate);
      return snapshot;
    },
  });
  const response = await api.fetch(request(`/api/brief?cert=${certificate}`));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const brief = await response.json() as BriefResponse;
  assert.equal(brief.quarters.length, 5);
  const latest = brief.quarters.at(-1);
  assert.ok(latest);
  assert.equal(latest.facts.totalRiskBasedCapital?.status, "inapplicable");
  assert.equal(latest.facts.totalRiskBasedCapital?.inputs.CBLRIND, 1);
  assert.equal(brief.comparisons.find(c => c.metric === "totalRiskBasedCapital" && c.period === "QoQ")?.status, "inapplicable");
});

test("Worker exposes empty results, filter parameters, and explicit input and upstream errors", async () => {
  const { snapshot } = await loadFixture("3389");
  const api = createApi({
    async searchActiveBanks(query, state) {
      if (query === "bad") throw new BankFindError("input", "Invalid query.");
      assert.equal(query, "First State Bank");
      assert.equal(state, "TX");
      return { candidates: [], total: 0, truncated: false, source: snapshot.institutions.source };
    },
    async loadBank(cert) {
      if (cert === "3389") throw new BankFindError("transport", "BankFind timed out.");
      throw new BankFindError("institution", "Could not confirm the bank.");
    },
  });
  const found = await api.fetch(request("/api/banks?q=First+State+Bank&state=TX"));
  assert.equal(found.status, 200);
  assert.deepEqual(await found.json(), { candidates: [], total: 0, truncated: false, source: snapshot.institutions.source });
  assert.equal((await api.fetch(request("/api/banks?q=bad"))).status, 400);
  assert.equal((await api.fetch(request("/api/brief?cert=1"))).status, 404);
  const outage = await api.fetch(request("/api/brief?cert=3389"));
  assert.equal(outage.status, 502);
  assert.deepEqual(await outage.json(), { error: { code: "transport", message: "BankFind timed out." } });
  const wrongMethod = await api.fetch(request("/api/brief", { method: "POST" }));
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get("allow"), "GET");
  assert.equal((await api.fetch(request("/api/no-such-route"))).status, 404);
});

test("Worker publishes one evidence-backed set and caps both engagement rankings at five", async () => {
  const { snapshot, certificate } = await loadFixture("58281");
  const api = createApi({
    async searchActiveBanks() { throw new Error("Unexpected search"); },
    async loadBank() { return snapshot; },
  });
  const response = await api.fetch(request(`/api/brief?cert=${certificate}`));
  assert.equal(response.status, 200);
  const brief = await response.json() as BriefResponse;
  const { groups, rankings } = brief.developments;
  assert.deepEqual(rankings["general-discovery"], ["growth", "funding", "earnings", "capital", "credit"]);
  assert.deepEqual(rankings["credit-risk-review"], ["credit", "portfolio", "growth", "capital", "funding"]);
  assert.equal(Object.keys(groups).length, 6);
  const facts = new Set(brief.quarters.flatMap(q => Object.values(q.facts).map(fact => fact.id)));
  for (const group of Object.values(groups)) {
    for (const signal of [group.lead, ...group.related]) {
      assert.ok(signal.checks.length > 0);
      assert.ok(signal.evidence.length && signal.evidence.every(id => facts.has(id)));
    }
  }
});
