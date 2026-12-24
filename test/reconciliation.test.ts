import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildBrief } from "../src/brief.js";
import { loadFixture } from "../src/fixtures.js";
import type { MetricId } from "../src/metrics.js";

interface Report {
  readonly certificate: string;
  readonly rssd: string;
  readonly date: string;
  readonly fields: Readonly<Record<string, number>>;
}

const { reports } = JSON.parse(await readFile(
  new URL("../../fixtures/ffiec-reconciliation.json", import.meta.url), "utf8",
)) as { reports: Report[] };

function field(report: Report, code: string): number {
  const value = report.fields[code];
  assert.equal(typeof value, "number", `${report.rssd}/${report.date} requires ${code}`);
  return value as number;
}

for (const certificate of ["3389", "58281"]) {
  for (const date of ["20260630", "20260930"]) {
    test(`FFIEC report checks for CERT ${certificate}, ${date}`, async () => {
      const { snapshot } = await loadFixture(certificate);
      const brief = buildBrief(snapshot, certificate);
      const history = reports.filter(r => r.certificate === certificate && r.date <= date);
      const report = history.at(-1);
      const quarter = brief.quarters.find(q => q.date === date);
      assert.ok(report && quarter);
      assert.equal(brief.institution.bankRssd, report.rssd);
      assert.equal(quarter.cblr, field(report, "RCOALE74"));
      const cell = (id: MetricId) => {
        const value = quarter.facts.get(id);
        assert.ok(value);
        return value;
      };
      const equivalent = (id: MetricId, expected: number, tolerance = 0) => {
        const value = cell(id);
        assert.equal(value.status, "available", id);
        if (value.status === "available") {
          assert.ok(Math.abs(value.value - expected) <= tolerance, `${id}: ${value.value} vs ${expected}`);
        }
      };

      const assets = field(report, "RCON2170");
      const loans = field(report, "RCON2122");
      const deposits = field(report, "RCON2200");
      const noncurrent = field(report, "RCON1403") + field(report, "RCON1407");
      const allowance = field(report, "RCON3123") + (report.fields.RCON3128 ?? 0);
      const netLoans = field(report, "RCON5369") + field(report, "RCONB529");
      equivalent("assets", assets);
      equivalent("deposits", deposits);
      equivalent("grossLoans", loans);
      equivalent("noncurrentBalance", noncurrent);
      equivalent("allowance", allowance);
      equivalent("noncurrentRatio", 100 * noncurrent / loans, 1e-10);
      equivalent("allowanceCoverage", 100 * allowance / noncurrent, 1e-10);
      equivalent("netLoansToDeposits", 100 * netLoans / deposits, 1e-10);
      equivalent("construction", field(report, "RCONF158") + field(report, "RCONF159"));
      equivalent("multifamily", field(report, "RCON1460"));
      equivalent("nonfarm", field(report, "RCONF160") + field(report, "RCONF161"));
      equivalent("tier1Leverage", field(report, "RCOA7204"), 0.00005);
      if (quarter.cblr === 1) {
        assert.equal(report.fields.RCOAA223, undefined);
        assert.equal(report.fields.RCOA7205, undefined);
        assert.equal(cell("totalRiskBasedCapital").status, "inapplicable");
      } else equivalent("totalRiskBasedCapital", field(report, "RCOA7205"), 0.00005);

      const mean = (code: string) => history.reduce((sum, prior) => sum + field(prior, code), 0) / history.length;
      const annualize = date === "20260630" ? 2 : 1.3333;
      equivalent("roaa", 100 * annualize * field(report, "RIAD4340") / mean("RCON2170"), 1e-10);
      equivalent("netChargeOffYtd", 100 * annualize
        * (field(report, "RIAD4635") - field(report, "RIAD4605")) / mean("RCON2122"), 1e-10);
      // Validate the earnings numerator. The earning-asset denominator is independently unresolved.
      assert.ok(Math.abs(Number(cell("nimYtd").inputs.NIMA) - field(report, "RIAD4074") * annualize) < 1e-8);
    });
  }
}
