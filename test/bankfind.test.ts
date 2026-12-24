import assert from "node:assert/strict";
import test from "node:test";
import { BankFindClient, BankFindError } from "../src/bankfind.js";
import type { BankFindRow } from "../src/bankfind.js";
import { loadFixture } from "../src/fixtures.js";

const envelope = (rows: readonly BankFindRow[], total = rows.length) =>
  Response.json({ meta: { total, index: { name: "test-index" } }, data: rows.map(data => ({ data })) });

function fails(code: BankFindError["code"]) {
  return (error: unknown) => error instanceof BankFindError && error.code === code;
}

test("Client confirms each active institution before requesting bank financials", async () => {
  for (const certificate of ["3389", "58281", "18053", "3510"]) {
    const { snapshot } = await loadFixture(certificate);
    const calls: URL[] = [];
    const client = new BankFindClient(async input => {
      const url = new URL(String(input));
      calls.push(url);
      return url.pathname.endsWith("/institutions")
        ? envelope(snapshot.institutions.rows) : envelope(snapshot.financials.rows);
    }, 100, () => new Date("2026-12-21T00:00:00Z"));
    const result = await client.loadBank(`00${certificate}`);
    assert.equal(calls.length, 2);
    assert.equal(calls[0]?.searchParams.get("filters"), `CERT:${certificate} AND ACTIVE:1`);
    assert.equal(calls[1]?.searchParams.get("filters"), `CERT:${certificate}`);
    assert.equal(calls[1]?.searchParams.get("sort_order"), "DESC");
    assert.equal(result.financials.source.retrievedAt, "2026-12-21T00:00:00.000Z");
    assert.equal(result.financials.source.index, "test-index");
  }
});

test("Invalid, missing, inactive, wrong and ambiguous certificates do not request financials", async () => {
  for (const rows of [[], [{ CERT: 3389, ACTIVE: 0, NAME: "Inactive" }],
    [{ CERT: 1, ACTIVE: 1, NAME: "Wrong bank" }],
    [{ CERT: 3389, ACTIVE: 1, NAME: "A" }, { CERT: 3389, ACTIVE: 1, NAME: "B" }]]) {
    let calls = 0;
    const client = new BankFindClient(async () => { calls++; return envelope(rows); });
    await assert.rejects(client.loadBank("3389"), fails("institution"));
    assert.equal(calls, 1);
    await assert.rejects(client.loadBank("3389 OR CERT:*"), fails("input"));
    assert.equal(calls, 1);
  }
});

test("Name search preserves ambiguity, validates phrase input and distinguishes an empty result", async () => {
  let issued: URL | undefined;
  const candidateRows = [
    { CERT: 1, ACTIVE: 1, NAME: "First State Bank", STALP: "TX" },
    { CERT: 2, ACTIVE: 1, NAME: "First State Bank", STALP: "TX" },
  ];
  const client = new BankFindClient(async input => {
    issued = new URL(String(input));
    return issued.searchParams.get("filters")?.includes("Fictitious") ? envelope([]) : envelope(candidateRows, 50);
  });
  const results = await client.searchActiveBanks("First State Bank", "tx");
  assert.equal(results.total, 50);
  assert.equal(results.truncated, true);
  assert.deepEqual(results.candidates.map(row => row.certificate), ["1", "2"]);
  assert.equal(issued?.searchParams.get("filters"), 'ACTIVE:1 AND NAME:"First State Bank" AND STALP:TX');
  assert.equal((await client.searchActiveBanks("Fictitious Test Bank")).total, 0);
  await assert.rejects(client.searchActiveBanks('First" OR CERT:*'), fails("input"));
});

test("Client separates HTTP, bad JSON, bad envelopes, row errors, and transport failures", async () => {
  const checks = [
    [new Response(null, { status: 429 }), "http"],
    [new Response(null, { status: 302, headers: { Location: "https://example.com" } }), "http"],
    [new Response("{"), "response"],
    [Response.json({ meta: {}, data: [] }), "response"],
    [Response.json({ meta: { total: 1 }, data: [null] }), "response"],
  ] as const;
  for (const [response, code] of checks) {
    await assert.rejects(new BankFindClient(async () => response).loadBank("3389"), fails(code));
  }
  const offline = new BankFindClient(async () => { throw new Error("offline"); });
  await assert.rejects(offline.loadBank("3389"), fails("transport"));
});

test("Client supplies a timeout signal", async () => {
  const client = new BankFindClient(async (_input, init) => {
    const signal = init?.signal;
    assert.ok(signal);
    const keepEventLoop = setTimeout(() => {}, 1_000);
    return new Promise<Response>((_resolve, reject) => {
      signal.addEventListener("abort", () => {
        clearTimeout(keepEventLoop);
        reject(signal.reason);
      }, { once: true });
    });
  }, 5);
  await assert.rejects(client.loadBank("3389"), /timed out/);
});

test("Certificate search returns candidates without requesting statements and respects state refinement", async () => {
  const { snapshot } = await loadFixture("3389");
  const filters: string[] = [];
  const client = new BankFindClient(async input => {
    const url = new URL(String(input));
    assert.equal(url.pathname, "/banks/institutions");
    const filter = url.searchParams.get("filters") ?? "";
    filters.push(filter);
    return filter.endsWith("STALP:CA") ? envelope([]) : envelope(snapshot.institutions.rows);
  });
  assert.equal((await client.searchActiveBanks("003389", "tx")).candidates[0]?.certificate, "3389");
  assert.equal((await client.searchActiveBanks("3389", "CA")).total, 0);
  assert.deepEqual(filters, ["CERT:3389 AND ACTIVE:1 AND STALP:TX", "CERT:3389 AND ACTIVE:1 AND STALP:CA"]);
  await assert.rejects(client.searchActiveBanks("0000"), fails("input"));
});
