import assert from "node:assert/strict";
import test from "node:test";
import { buildBrief } from "../src/brief.js";
import type { BankFindRow } from "../src/bankfind.js";
import { loadFixture } from "../src/fixtures.js";
import { provisionalThresholds, unresolvedRatios } from "../src/signal-config.js";
import { evaluateDevelopments } from "../src/signals.js";
import type { Decision, Signal } from "../src/signals.js";

const dates = ["20250930", "20251231", "20260331", "20260630", "20260930"];
const sparse = await loadFixture("sparse");
const base: BankFindRow = {
  CERT: sparse.certificate, ASSET: 1_000_000, DEP: 500_000, LNLSGR: 500_000,
  RBC1AAJ: 10, AVASSETJ: 1_000_000, CBLRIND: 0, RBCRWAJ: 13, RWAJT: 700_000,
  LNLSGRJ: 500_000, NCLNLS: 500, NCLNLSR: 0.1, LNATRESJ: 500, LNRESNCR: 100,
  LNRENRES: 50_000, OTHBFHLB: 0, BRO: 0, NTLNLSR: 0.10, LNLSGR5: 500_000,
};

function model(patches: Record<string, BankFindRow | null>) {
  const rows = dates.flatMap(REPDTE => patches[REPDTE] === null ? [] : [{
    ...base, ...patches[REPDTE], REPDTE,
  }]);
  return buildBrief({
    ...sparse.snapshot, financials: { ...sparse.snapshot.financials, rows, total: rows.length },
  }, sparse.certificate);
}

type Evaluation = ReturnType<typeof evaluateDevelopments>;
function find(
  evaluation: Evaluation, metric: Decision["metric"], rule: Decision["rule"] = "ratio",
  period: Decision["period"] = "YoY", date = "20260930",
) {
  const value = evaluation.decisions.find(d => d.metric === metric && d.rule === rule && d.period === period && d.date === date);
  assert.ok(value, `Expected ${metric}/${rule}/${period}/${date}`);
  return value;
}

function qualified(decision: Decision): Signal {
  assert.equal(decision.status, "qualified");
  return decision.signal;
}

async function fixture(name: string) {
  const input = await loadFixture(name);
  return buildBrief(input.snapshot, input.certificate);
}

test("inclusive threshold gates use full precision and reject just-below boundaries", () => {
  const at = evaluateDevelopments(model({ "20260930": {
    ASSET: 1_050_000, DEP: 485_000, RBC1AAJ: 10.25, NTLNLSR: 0.20, OTHBFHLB: 10_500,
  } }));
  assert.equal(find(at, "assets", "growth").status, "qualified");
  assert.equal(find(at, "deposits", "growth", "QoQ").status, "qualified");
  assert.equal(find(at, "tier1Leverage").status, "qualified");
  assert.equal(find(at, "netChargeOffYtd").status, "qualified");
  assert.equal(find(at, "fhlbAdvances", "funding").status, "qualified");
  const below = evaluateDevelopments(model({ "20260930": {
    ASSET: 1_049_999, DEP: 485_001, RBC1AAJ: 10.24999, NTLNLSR: 0.19999, OTHBFHLB: 10_499,
  } }));
  assert.equal(find(below, "assets", "growth").status, "below");
  assert.equal(find(below, "deposits", "growth", "QoQ").status, "below");
  assert.equal(find(below, "tier1Leverage").status, "below");
  assert.equal(find(below, "netChargeOffYtd").status, "below");
  assert.equal(find(below, "fhlbAdvances", "funding").status, "below");
  const raised = { ...provisionalThresholds, growth: { YoY: 5.1, QoQ: 3.1 } };
  assert.equal(find(evaluateDevelopments(model({ "20260930": { ASSET: 1_050_000 } }), raised), "assets", "growth").status, "below");
});

test("portfolio shifts require both inclusive gates and preserve current-period and latest scale facts", () => {
  const pair = model({ "20250930": { LNLSGR: 425_000, LNRENRES: 42_500 },
    "20260930": { LNRENRES: 40_000, LNRENROW: 39_000, LNRENROT: 1000 } });
  const result = evaluateDevelopments(pair);
  const signal = qualified(find(result, "nonfarmShare", "portfolio"));
  assert.equal(signal.multiple, 1);
  assert.deepEqual(signal.checks.map(x => x.actual), [2, 0.5]);
  assert.ok(signal.evidence.includes(`${sparse.certificate}:20260930:grossLoans`));
  assert.ok(signal.evidence.includes(`${sparse.certificate}:20250930:nonfarm`));
  assert.ok(result.decisions.every(d => d.metric !== "ownerOccupiedShare" && d.metric !== "otherNonfarmShare"));

  const shareOnly = model({ "20250930": { LNLSGR: 333_000, LNRENRES: 40_001 }, "20260930": { LNRENRES: 40_000 } });
  const dollarsOnly = model({ "20260930": { LNRENRES: 59_900 } });
  assert.equal(find(evaluateDevelopments(shareOnly), "nonfarmShare", "portfolio").status, "below");
  assert.equal(find(evaluateDevelopments(dollarsOnly), "nonfarmShare", "portfolio").status, "below");
});

test("loan and deposit divergence enforces direction, the gap and an underlying growth move", () => {
  const at = evaluateDevelopments(model({ "20260930": { LNLSGR: 515_000, DEP: 490_000 } }));
  const signal = qualified(find(at, "grossLoans", "loan-deposit-divergence", "QoQ"));
  assert.equal(signal.movements.length, 2);
  assert.equal(signal.evidence.length, 4);
  const growth = at.rankings["general-discovery"].find(group => group.topic === "growth");
  assert.equal(growth?.lead.rule, "loan-deposit-divergence");
  assert.ok(!growth?.related.some(s => s.metric === "grossLoans" && s.period === "QoQ"));

  for (const [loans, deposits] of [[512_500, 487_500], [515_000, 490_001], [530_000, 505_000]]) {
    const result = evaluateDevelopments(model({ "20260930": { LNLSGR: loans, DEP: deposits } }));
    assert.equal(find(result, "grossLoans", "loan-deposit-divergence", "QoQ").status, "below");
  }
});

test("allowance denominators admit equality, withhold a smaller positive base, and reject a zero", () => {
  const at = evaluateDevelopments(model({ "20260930": { LNATRESJ: 600, LNRESNCR: 120 } }));
  const signal = qualified(find(at, "allowanceCoverage"));
  assert.equal(signal.multiple, 1);
  assert.deepEqual(signal.checks.map(x => x.actual), [20, 0.1, 0.1, 500]);
  assert.ok(signal.movements.some(change => change.metric === "allowance"));
  assert.ok(signal.movements.some(change => change.metric === "noncurrentBalance"));

  for (const date of ["20250930", "20260930"]) {
    const low = evaluateDevelopments(model({ [date]: { NCLNLS: 499 }, "20260630": { LNRESNCR: 124 } }));
    assert.equal(find(low, "allowanceCoverage").status, "withheld");
  }
  const zero = evaluateDevelopments(model({ "20260930": { NCLNLS: 0, LNRESNCR: 500 } }));
  assert.equal(find(zero, "allowanceCoverage").status, "unavailable");
});

test("credit divergence compares YoY charge-offs on the same basis and excludes a 0.10 pp rise", () => {
  const stable = evaluateDevelopments(model({ "20260930": { NCLNLS: 1750, NCLNLSR: 0.35, NTLNLSR: 0.15 } }));
  const signal = qualified(find(stable, "noncurrentRatio", "credit-divergence"));
  assert.equal(signal.movements[1]?.basis, "annualized YTD");
  assert.equal(signal.movements[1]?.delta.toFixed(2), "0.05");
  const rising = evaluateDevelopments(model({ "20260930": { NCLNLS: 1750, NCLNLSR: 0.35, NTLNLSR: 0.20 } }));
  assert.equal(find(rising, "noncurrentRatio", "credit-divergence").status, "below");
  assert.equal(find(stable, "noncurrentRatio", "credit-divergence", "QoQ").status, "withheld");
  assert.ok(stable.decisions.every(d => d.metric !== "netChargeOffYtd" || d.period === "YoY"));
});

test("unresolved methodology stays visible as facts and never automatically qualifies", () => {
  const brief = model({ "20260930": {
    NTLNLSQR: 20, ROE: 20, NIMY: 20, ERNAST5: 800_000, NIMYQ: 20, EEFFR: 100, IEFF: 50_000, EEFFQR: 100,
  } });
  const result = evaluateDevelopments(brief);
  for (const id of unresolvedRatios) {
    assert.equal(brief.quarters.at(-1)?.facts.get(id)?.status, "available");
    const decisions = result.decisions.filter(d => d.metric === id);
    assert.ok(decisions.length > 0);
    assert.ok(decisions.every(d => d.status === "withheld"));
  }
});

test("ordering is stable, strongest wins within the topic and exact ties break by metric ID", () => {
  const brief = model({ "20260930": { ASSET: 1_050_000, DEP: 525_000, RBC1AAJ: 10.5 } });
  const first = evaluateDevelopments(brief);
  assert.deepEqual(first, evaluateDevelopments(brief));
  const discovery = first.rankings["general-discovery"];
  const credit = first.rankings["credit-risk-review"];
  assert.deepEqual(discovery.map(g => g.topic), ["growth", "capital"]);
  assert.equal(discovery[0]?.lead.metric, "assets");
  assert.deepEqual(discovery[0], credit.find(g => g.topic === "growth"));
  const largerDeposit = evaluateDevelopments(model({ "20260930": { ASSET: 1_050_000, DEP: 550_000 } }));
  assert.equal(largerDeposit.rankings["general-discovery"][0]?.lead.metric, "deposits");
});

test("PointBank coverage qualifies under the approved floor but supports the noncurrent move", async () => {
  const brief = await fixture("3389");
  const actual = evaluateDevelopments(brief);
  const credit = actual.rankings["credit-risk-review"][0];
  assert.equal(credit?.lead.metric, "noncurrentRatio");
  assert.equal(credit?.lead.rule, "credit-divergence");
  assert.equal(credit?.lead.previousDate, "20250930");
  assert.equal(credit?.lead.date, "20260930");
  assert.ok(credit?.related.some(signal =>
    signal.metric === "noncurrentRatio" && signal.previousDate === "20251231" && signal.date === "20260331",
  ));
  assert.equal(credit?.related.filter(s => s.metric === "allowanceCoverage").length, 3);
  const higher = evaluateDevelopments(brief, { ...provisionalThresholds, allowanceMinNoncurrentPercent: 0.15 });
  assert.equal(higher.rankings["credit-risk-review"][0]?.lead.metric, "noncurrentRatio");
  assert.equal(higher.decisions.filter(d => d.metric === "allowanceCoverage" && d.status === "withheld").length, 3);
  const ungroupedPriority = evaluateDevelopments(brief, provisionalThresholds, { prioritizeCoverage: true });
  assert.equal(ungroupedPriority.rankings["credit-risk-review"][0]?.lead.metric, "allowanceCoverage");
  const factIds = new Set(brief.quarters.flatMap(q => [...q.facts.values()].map(f => f.id)));
  for (const decision of actual.decisions) {
    if (decision.status === "qualified") assert.ok(decision.signal.evidence.every(id => factIds.has(id)));
  }
});

test("exact historical quarters are considered, missing slots are not bridged, and CBLR never reads as a fall to zero", async () => {
  const result = evaluateDevelopments(model({
    "20260630": null, "20260930": { ASSET: 1_100_000, CBLRIND: 1, RBCRWAJ: 0, RWAJT: 0 },
    "20251231": { ASSET: 1_100_000 },
  }));
  assert.equal(find(result, "assets", "growth", "QoQ").status, "unavailable");
  assert.equal(find(result, "assets", "growth", "QoQ", "20251231").status, "qualified");
  assert.equal(find(result, "totalRiskBasedCapital").status, "unavailable");
  const riviera = evaluateDevelopments(await fixture("58281"));
  assert.equal(find(riviera, "totalRiskBasedCapital", "ratio", "QoQ").status, "unavailable");
  assert.ok(riviera.decisions.some(d => d.metric === "totalRiskBasedCapital" && d.date === "20260630" && d.status === "qualified"));
});

test("the sparse fixture and an entirely absent financial history abstain for both lenses", async () => {
  const result = evaluateDevelopments(await fixture("sparse"));
  assert.deepEqual(Object.values(result.rankings), [[], []]);
  assert.equal(find(result, "allowanceCoverage").status, "unavailable");
  assert.equal(find(result, "tier1Leverage").status, "unavailable");
  const empty = evaluateDevelopments(model(Object.fromEntries(dates.map(date => [date, null]))));
  assert.deepEqual(empty, { decisions: [], rankings: { "general-discovery": [], "credit-risk-review": [] } });
});

test("configuration rejects zero ranking thresholds and invalid denominator minima", () => {
  const brief = model({});
  assert.throws(() => evaluateDevelopments(brief, { ...provisionalThresholds, portfolioPoints: 0 }), /thresholds must be finite and positive/);
  assert.throws(() => evaluateDevelopments(brief, { ...provisionalThresholds, allowanceMinNoncurrentPercent: NaN }), /denominator minima/);
});

test("PointBank leads with the current loan/deposit divergence and funding increase in both engagements", async () => {
  const result = evaluateDevelopments(await fixture("3389"));
  for (const ranking of Object.values(result.rankings)) {
    const growth = ranking.find(group => group.topic === "growth");
    const funding = ranking.find(group => group.topic === "funding");
    assert.equal(growth?.lead.rule, "loan-deposit-divergence");
    assert.equal(growth.lead.period, "QoQ");
    assert.equal(growth.lead.date, "20260930");
    assert.ok(growth.related.some(s => s.metric === "deposits" && s.date === "20251231"));
    assert.ok(growth.related.some(s => s.metric === "grossLoans" && s.period === "YoY"));
    assert.equal(funding?.lead.metric, "fhlbAdvances");
    assert.equal(funding.lead.movements[0]?.current, 147_000);
    assert.ok(funding.related.some(s => s.metric === "fhlbAdvances" && s.movements[0]?.delta === -95_000));
    assert.ok(["20260331", "20260630", "20260930"].every(date => funding.related.some(s =>
      s.metric === "fhlbAdvances" && s.date === date && s.period === "QoQ" && (s.movements[0]?.delta ?? 0) > 0,
    )));
  }
});

test("a persistent shift can lead on current YoY even after sequential changes settle", () => {
  const result = evaluateDevelopments(model(Object.fromEntries(dates.slice(1).map(date => [date, { ASSET: 1_070_000 }]))));
  const growth = result.rankings["general-discovery"].find(group => group.topic === "growth");
  assert.equal(growth?.lead.period, "YoY");
  assert.equal(growth.lead.date, "20260930");
  assert.equal(find(result, "assets", "growth", "QoQ").status, "below");
  assert.ok(growth.related.some(s => s.date === "20251231" && s.period === "QoQ"));
});

test("a qualifying current reversal leads ahead of the same series' larger opposite annual move", () => {
  const result = evaluateDevelopments(model({ "20260630": { ASSET: 1_300_000 }, "20260930": { ASSET: 1_250_000 } }));
  const growth = result.rankings["general-discovery"].find(group => group.topic === "growth");
  assert.equal(growth?.lead.period, "QoQ");
  assert.ok((growth.lead.movements[0]?.delta ?? 0) < 0);
  assert.equal(growth.related.find(s => s.period === "YoY")?.movements[0]?.delta, 25);
});

test("qualifying history can lead after current changes fall below both thresholds", () => {
  const result = evaluateDevelopments(model({
    "20251231": { ASSET: 1_080_000 }, "20260331": { ASSET: 1_040_000 },
    "20260630": { ASSET: 1_040_000 }, "20260930": { ASSET: 1_040_000 },
  }));
  const growth = result.rankings["general-discovery"].find(group => group.topic === "growth");
  assert.equal(growth?.lead.date, "20251231");
  assert.equal(find(result, "assets", "growth", "YoY").status, "below");
  assert.equal(find(result, "assets", "growth", "QoQ").status, "below");
  assert.ok(growth.related.some(s => s.date === "20260331" && (s.movements[0]?.delta ?? 0) < 0));
});

test("a current noncurrent-loan reversal can lead ahead of the opposite annual credit divergence", () => {
  const result = evaluateDevelopments(model({
    "20260630": { NCLNLS: 5500, NCLNLSR: 1.10 },
    "20260930": { NCLNLS: 3500, NCLNLSR: 0.70, NTLNLSR: 0.15 },
  }));
  const credit = result.rankings["credit-risk-review"].find(group => group.topic === "credit");
  assert.equal(credit?.lead.metric, "noncurrentRatio");
  assert.equal(credit.lead.period, "QoQ");
  assert.ok(credit.related.some(signal => signal.rule === "credit-divergence" && signal.period === "YoY"));
});
