import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { buildBrief } from "../src/brief.js";
import type { Brief } from "../src/brief.js";
import type { BankFindRow, Snapshot } from "../src/bankfind.js";
import { loadFixture } from "../src/fixtures.js";
import { formatNumber, renderBrief } from "../src/render.js";
import { metricIds } from "../src/metrics.js";
import type { MetricId } from "../src/metrics.js";

async function frozen(name: string) {
  const { snapshot, certificate } = await loadFixture(name);
  return buildBrief(snapshot, certificate);
}

function fact(brief: Brief, id: MetricId, date = "20260930") {
  const value = brief.quarters.find(q => q.date === date)?.facts.get(id);
  assert.ok(value, `Missing fact ${id} at ${date}`);
  return value;
}

function available(value: { readonly status: string; readonly value?: number }) {
  assert.equal(value.status, "available");
  assert.notEqual(value.value, undefined);
  return value.value as number;
}

function change(brief: Brief, id: MetricId, period: "YoY" | "QoQ") {
  const result = brief.comparisons.find(c => c.metric === id && c.period === period);
  assert.ok(result, `Missing comparison ${id} ${period}`);
  return result;
}

function replaceLatest(snapshot: Snapshot, patch: BankFindRow): Snapshot {
  const rows = snapshot.financials.rows.map(row => row.REPDTE === "20260930" ? { ...row, ...patch } : row);
  return { ...snapshot, financials: { ...snapshot.financials, rows } };
}

function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);
}

test("PointBank balances and growth match the June, September and prior September spot checks", async () => {
  const brief = await frozen("3389");
  const checks = [
    ["assets", 1_163_633, 1_088_042, "6.95"],
    ["deposits", 941_905, 905_237, "4.05"],
    ["grossLoans", 625_497, 563_684, "10.97"],
  ] as const;
  for (const [id, current, previous, display] of checks) {
    assert.equal(available(fact(brief, id)), current);
    const yoy = change(brief, id, "YoY");
    close(available(yoy), 100 * (current / previous - 1));
    assert.equal(formatNumber(available(yoy)), display);
    assert.deepEqual(yoy.evidence, [`3389:20260930:${id}`, `3389:20250930:${id}`]);
  }
  const loans = available(change(brief, "grossLoans", "QoQ"));
  const deposits = available(change(brief, "deposits", "QoQ"));
  assert.equal(available(fact(brief, "grossLoans", "20260630")), 592_072);
  assert.equal(available(fact(brief, "deposits", "20260630")), 968_349);
  assert.equal(formatNumber(loans), "5.65");
  assert.equal(formatNumber(deposits), "-2.73");
  assert.equal(formatNumber(loans - deposits), "8.38");
});

test("PointBank credit and nonfarm shares use the specified inputs at full precision", async () => {
  const brief = await frozen("3389");
  const share = fact(brief, "nonfarmShare");
  assert.deepEqual(share.inputs, { LNRENRES: 282_115, LNLSGR: 625_497 });
  close(available(share), 282_115 / 625_497 * 100);
  assert.equal(formatNumber(available(share)), "45.10");
  assert.equal(formatNumber(available(fact(brief, "nonfarmShare", "20250930"))), "37.37");
  assert.equal(formatNumber(available(change(brief, "nonfarmShare", "YoY"))), "7.73");
  close(available(fact(brief, "allowanceCoverage")), 9_481 / 10_407 * 100);
  close(available(fact(brief, "noncurrentRatio")), 10_407 / 625_497 * 100);
  assert.equal(formatNumber(available(fact(brief, "allowanceCoverage"))), "91.10");
  assert.equal(formatNumber(available(fact(brief, "noncurrentRatio"))), "1.66");
  assert.equal(formatNumber(available(change(brief, "noncurrentRatio", "YoY"))), "1.55");
  assert.equal(available(fact(brief, "ownerOccupied")), 169_599);
  assert.equal(available(fact(brief, "otherNonfarm")), 112_516);
  assert.equal(brief.quarters.at(-1)?.occupancyResidual?.value, 0);
});

test("Every PointBank MVP metric has a dated source and its exact field inputs", async () => {
  const brief = await frozen("3389");
  for (const id of metricIds) {
    const value = fact(brief, id);
    assert.equal(value.status, "available", id);
    assert.equal(value.certificate, "3389");
    assert.equal(value.date, "20260930");
    assert.ok(value.unit && value.basis && value.source.index && value.source.retrievedAt);
    assert.ok(value.source.url.startsWith("https://api.fdic.gov/banks/financials?"));
    assert.ok(Object.keys(value.inputs).length >= 1, id);
  }
});

test("American Riviera Bank masks the CBLR transition and preserves leverage", async () => {
  const brief = await frozen("58281");
  assert.equal(brief.quarters.at(-1)?.cblr, 1);
  const riskBased = fact(brief, "totalRiskBasedCapital");
  assert.equal(riskBased.status, "inapplicable");
  assert.deepEqual(riskBased.inputs, { RBCRWAJ: 0, RWAJT: 0, RBC: 0, CBLRIND: 1 });
  assert.equal(fact(brief, "totalRiskBasedCapital", "20260630").status, "available");
  assert.equal(change(brief, "totalRiskBasedCapital", "QoQ").status, "inapplicable");
  assert.equal(formatNumber(available(fact(brief, "tier1Leverage"))), "11.13");
});

test("Sparse data preserves the exact five quarterly slots and distinguishes absent and zero data", async () => {
  const brief = await frozen("sparse");
  assert.equal(brief.synthetic, true);
  assert.equal(brief.institution.topHolder, undefined);
  assert.deepEqual(brief.quarters.map(q => [q.date, q.state]), [
    ["20250930", "missing"], ["20251231", "reported"], ["20260331", "reported"],
    ["20260630", "missing"], ["20260930", "reported"],
  ]);
  assert.equal(available(fact(brief, "assets")), 290_000);
  assert.equal(available(fact(brief, "grossLoans")), 70_000);
  assert.equal(available(fact(brief, "agricultureShare")), 0);
  assert.equal(fact(brief, "deposits").status, "missing");
  assert.equal(fact(brief, "netLoansToDeposits").status, "missing");
  assert.equal(fact(brief, "allowanceCoverage").status, "invalid");
  assert.equal(fact(brief, "totalRiskBasedCapital").status, "invalid");
  assert.equal(fact(brief, "tier1Leverage").status, "unverified");
  assert.deepEqual(change(brief, "assets", "YoY").evidence, []);
  assert.deepEqual(change(brief, "assets", "QoQ").evidence, []);
});

test("Zero gross loans suppress portfolio shares and allow a -100% growth change", async () => {
  const { certificate, snapshot } = await loadFixture("3389");
  const brief = buildBrief(replaceLatest(snapshot, { LNLSGR: 0 }), certificate);
  for (const id of ["nonfarmShare", "agricultureShare", "ownerOccupiedShare"] as const) {
    assert.equal(fact(brief, id).status, "invalid");
  }
  assert.equal(available(change(brief, "grossLoans", "YoY")), -100);
});

test("Basis, denominator, invalid fields and negative net recoveries are handled per metric", async () => {
  const { certificate, snapshot } = await loadFixture("3389");
  const brief = buildBrief(replaceLatest(snapshot, {
    NTLNLSR: -0.07, NTLNLSQR: -0.08, ERNAST5: 0, IEFF: -10, RWAJT: null, CBLRIND: undefined,
    ASSET: Infinity, LNCON: "1200", LNLSGRJ: null,
  }), certificate);
  assert.equal(available(fact(brief, "netChargeOffYtd")), -0.07);
  assert.equal(available(fact(brief, "netChargeOffQuarter")), -0.08);
  for (const id of ["netChargeOffYtd", "roaa", "roae", "nimYtd", "efficiencyYtd"]) {
    assert.equal(brief.comparisons.some(c => c.metric === id && c.period === "QoQ"), false);
  }
  assert.equal(change(brief, "netChargeOffQuarter", "QoQ").basis, "annualized quarter");
  assert.equal(change(brief, "roaa", "YoY").previousDate, "20250930");
  assert.equal(fact(brief, "nimYtd").status, "invalid");
  assert.equal(fact(brief, "efficiencyYtd").status, "invalid");
  assert.equal(fact(brief, "assets").status, "invalid");
  assert.equal(fact(brief, "consumer").status, "invalid");
  assert.equal(fact(brief, "totalRiskBasedCapital").status, "unverified");
  assert.equal(fact(brief, "noncurrentRatio").status, "unverified");
});

test("Duplicates, invalid dates and empty financials produce explicit coverage without substitution", async () => {
  const { certificate, snapshot } = await loadFixture("3389");
  const { financials } = snapshot;
  const latest = financials.rows.find(row => row.REPDTE === "20260930");
  assert.ok(latest);
  const make = (rows: readonly BankFindRow[]) => buildBrief({ ...snapshot, financials: { ...financials, rows } }, certificate);
  const deduped = make([{ ...latest, CERT: "003389" }, ...financials.rows, { CERT: 3389, REPDTE: "20260931" }]);
  assert.equal(deduped.quarters.at(-1)?.state, "reported");
  assert.equal(deduped.notes.length, 2);
  const conflicting = make([{ ...latest, ASSET: 0 }, ...financials.rows, latest]);
  assert.equal(conflicting.quarters.at(-1)?.state, "conflict");
  assert.equal(fact(conflicting, "assets").status, "missing");
  assert.equal(make([]).quarters.length, 0);
  assert.throws(() => make([...financials.rows, { ...latest, CERT: 58281 }]), /certificate match/);
});

test("Whole-bank scaling, separate holder IDs and domestic portfolio components are preserved", async () => {
  const bofa = await frozen("3510");
  assert.equal(bofa.institution.bankRssd, "480228");
  assert.equal(bofa.institution.topHolder?.rssd, "1073757");
  assert.equal(available(fact(bofa, "assets")) * 1000, 2_657_391_000_000);
  assert.equal(formatNumber(available(fact(bofa, "assets")) / 1_000_000), "2,657.39");
  assert.ok(available(fact(bofa, "deposits")) > Number(fact(bofa, "brokeredDepositShare").inputs.DEPDOM));
  const { snapshot, certificate } = await loadFixture("3510");
  const withHomeEquity = buildBrief(replaceLatest(snapshot, { LNRELOC: 999_999, LNRENROT: 2 }), certificate);
  assert.equal(available(fact(withHomeEquity, "residential")), available(fact(bofa, "residential")));
  assert.notEqual(withHomeEquity.quarters.at(-1)?.occupancyResidual?.value, 0);
  assert.match(renderBrief(withHomeEquity), /Nonfarm balance less occupancy components/);
  const hawaii = await frozen("18053");
  assert.equal(available(fact(hawaii, "brokeredDeposits")), 0);
  assert.equal(available(fact(hawaii, "brokeredDepositShare")), 0);
});

test("Render rounds display ties away from zero", () => {
  assert.equal(formatNumber(1.125), "1.13");
  assert.equal(formatNumber(-1.125), "-1.13");
  assert.equal(formatNumber(-0), "0.00");
});

test("Every portfolio share uses its own balance and gross loans, with a separate domestic broker share", async () => {
  const brief = await frozen("3389");
  const shares = [
    ["construction", "constructionShare"], ["multifamily", "multifamilyShare"],
    ["nonfarm", "nonfarmShare"], ["residential", "residentialShare"],
    ["commercialIndustrial", "commercialIndustrialShare"], ["consumer", "consumerShare"],
    ["agriculture", "agricultureShare"], ["farmland", "farmlandShare"],
    ["ownerOccupied", "ownerOccupiedShare"], ["otherNonfarm", "otherNonfarmShare"],
  ] as const;
  for (const [balance, share] of shares) {
    close(available(fact(brief, share)), 100 * available(fact(brief, balance)) / 625_497);
  }
  const bofa = await frozen("3510");
  const brokered = fact(bofa, "brokeredDepositShare");
  close(available(brokered), 100 * Number(brokered.inputs.BRO) / Number(brokered.inputs.DEPDOM));
});

test("Growth with a zero or negative prior-period balance is invalid and carries both dated facts", async () => {
  const { snapshot, certificate } = await loadFixture("3389");
  const rows = snapshot.financials.rows.map(row => row.REPDTE === "20250930" ? { ...row, ASSET: 0 }
    : row.REPDTE === "20260630" ? { ...row, ASSET: -1 } : row);
  const brief = buildBrief({ ...snapshot, financials: { ...snapshot.financials, rows } }, certificate);
  for (const period of ["YoY", "QoQ"] as const) {
    const delta = change(brief, "assets", period);
    assert.equal(delta.status, "invalid");
    assert.equal(delta.evidence.length, 2);
  }
});

test("The saved PointBank brief matches the frozen CLI rendering", async () => {
  const expected = await readFile(new URL("../../docs/POINTBANK_FACTUAL_BRIEF.md", import.meta.url), "utf8");
  assert.equal(renderBrief(await frozen("3389")), expected);
});

test("Comparisons retain invalid, unverified and prior-quarter inapplicable statuses", async () => {
  const { snapshot, certificate } = await loadFixture("3389");
  const sparse = buildBrief(replaceLatest(snapshot, { IEFF: 0, AVASSETJ: null }), certificate);
  const efficiency = change(sparse, "efficiencyYtd", "YoY");
  assert.equal(efficiency.status, "invalid");
  const leverage = change(sparse, "tier1Leverage", "QoQ");
  assert.equal(leverage.status, "unverified");
  const rows = snapshot.financials.rows.map(row => row.REPDTE === "20260630" ? { ...row, CBLRIND: 1 } : row);
  const priorElection = buildBrief({ ...snapshot, financials: { ...snapshot.financials, rows } }, certificate);
  const capital = change(priorElection, "totalRiskBasedCapital", "QoQ");
  assert.equal(capital.status, "inapplicable");
  assert.match(capital.reason, /^Comparison quarter:/);
});
