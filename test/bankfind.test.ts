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

function directory(rows: readonly BankFindRow[]) {
  const calls: URL[] = [];
  const client = new BankFindClient(async input => {
    const url = new URL(String(input));
    calls.push(url);
    assert.equal(url.pathname, "/banks/institutions");
    const filters = url.searchParams.get("filters") ?? "";
    const name = /^ACTIVE:1 AND NAME:\/(.+)\/(?: AND STALP:([A-Z]{2}))?$/.exec(filters);
    const cert = /^CERT:(\d+) AND ACTIVE:1(?: AND STALP:([A-Z]{2}))?$/.exec(filters);
    assert.ok(name || cert, filters);
    const region = (name ?? cert)?.[2];
    const pattern = name ? new RegExp(`^(?:${name[1]})$`, "iu") : undefined;
    const matches = rows.filter(row => row.ACTIVE === 1 && (!region || row.STALP === region)
      && (pattern ? pattern.test(String(row.NAME)) : String(row.CERT) === cert?.[1]));
    return envelope(matches.slice(0, Number(url.searchParams.get("limit"))), matches.length);
  });
  return { client, calls };
}

test("Non-fixture bank names support partials, case, spacing and punctuation with certificate lookup preserved", async () => {
  const { client, calls } = directory([
    { CERT: 5510, ACTIVE: 1, NAME: "Frost  Bank", STALP: "TX", NAMEHCR: "Cullen/Frost Bankers, Inc." },
    { CERT: 11063, ACTIVE: 1, NAME: "First-Citizens Bank & Trust Company", STALP: "NC" },
    { CERT: 6548, ACTIVE: 1, NAME: "U.S. Bank National Association", STALP: "OH" },
    { CERT: 4297, ACTIVE: 1, NAME: "Capital One, National Association", STALP: "VA" },
    { CERT: 999, ACTIVE: 0, NAME: "Frost Bank", STALP: "TX" },
  ]);
  const cases = [
    ["Frost", "5510"], ["Frost Bank", "5510"], ["FROST BANK", "5510"], ["Frost  Bank", "5510"],
    ["Frost\tBank", "5510"], ["First Citizens", "11063"], ["First/Citizens Bank", "11063"],
    ["U.S. Bank", "6548"], ["US Bank", "6548"], ["Capital One National Assoc", "4297"],
  ] as const;
  for (const [query, cert] of cases) {
    const result = await client.searchActiveBanks(query);
    assert.deepEqual(result.candidates.map(bank => bank.certificate), [cert], query);
    assert.equal(result.total, 1, query);
    assert.equal(result.truncated, false, query);
  }
  const exact = await client.searchActiveBanks("5510", "tx");
  assert.equal(exact.candidates[0]?.name, "Frost  Bank");
  assert.equal(calls.at(-1)?.searchParams.get("filters"), "CERT:5510 AND ACTIVE:1 AND STALP:TX");
  assert.equal((await client.searchActiveBanks("Frost", "CA")).total, 0);
  assert.equal((await client.searchActiveBanks("Cullen/Frost Bankers")).total, 0);
  assert.equal((await client.searchActiveBanks("Fictitious Test Bank")).total, 0);
});

test("Name search ranks exact and prefix matches, keeps ambiguous results, and retrieves exact names past the first page", async () => {
  const { client, calls } = directory([
    { CERT: 4, ACTIVE: 1, NAME: "The First State Bank", STALP: "TX" },
    { CERT: 3, ACTIVE: 1, NAME: "First State Bank of Dallas", STALP: "TX" },
    ...Array.from({ length: 20 }, (_, index) => ({
      CERT: 100 + index, ACTIVE: 1, NAME: `First State Bank of Town ${index}`, STALP: "IA",
    })),
    { CERT: 1, ACTIVE: 1, NAME: "First  State Bank", STALP: "TX" },
    { CERT: 2, ACTIVE: 1, NAME: "First-State Bank", STALP: "TX" },
    { CERT: 5, ACTIVE: 1, NAME: "First State Bank", STALP: "IA" },
  ]);
  const broad = await client.searchActiveBanks("First State Bank");
  assert.equal(broad.total, 25);
  assert.equal(broad.truncated, true);
  assert.equal(broad.candidates.length, 20);
  assert.deepEqual(broad.candidates.slice(0, 4).map(bank => bank.certificate), ["1", "2", "5", "3"]);
  assert.equal(new Set(broad.candidates.map(bank => bank.certificate)).size, 20);
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.searchParams.get("limit") === "20"));
  const narrowed = await client.searchActiveBanks("First State Bank", "tx");
  assert.equal(narrowed.total, 4);
  assert.equal(narrowed.truncated, false);
  assert.deepEqual(narrowed.candidates.map(bank => bank.certificate), ["1", "2", "3", "4"]);
  assert.equal(calls.length, 3);
});

test("Name search rejects filter syntax and invalid states before making any request", async () => {
  const { client, calls } = directory([]);
  for (const query of ['First" OR CERT:*', "Frost* OR ACTIVE:0", "Frost\\/Bank", "Frost /.* /", "Bank[abc]"]) {
    await assert.rejects(client.searchActiveBanks(query), fails("input"), query);
  }
  await assert.rejects(client.searchActiveBanks("Frost", "TX OR ACTIVE:0"), fails("input"));
  assert.equal(calls.length, 0);
  assert.equal((await client.searchActiveBanks("Frost OR Bank")).total, 0);
});

test("Name search distinguishes an upstream failure from an empty result", async () => {
  const offline = new BankFindClient(async () => { throw new Error("offline"); });
  await assert.rejects(offline.searchActiveBanks("Frost"), fails("transport"));
  const unavailable = new BankFindClient(async () => new Response(null, { status: 503 }));
  await assert.rejects(unavailable.searchActiveBanks("Frost"), fails("http"));
  const invalid = new BankFindClient(async () => {
    return envelope([{ CERT: 5510, ACTIVE: 0, NAME: "Frost Bank" }]);
  });
  await assert.rejects(invalid.searchActiveBanks("Frost"), fails("response"));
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
