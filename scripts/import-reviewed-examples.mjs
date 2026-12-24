import { readFile, writeFile } from "node:fs/promises";
import { loadFixture } from "../dist/src/fixtures.js";
import { recordedBrief } from "../dist/src/recorded-examples.js";
import { meetingConfig } from "../dist/src/meeting-config.js";

const [input, certificate = "3389"] = process.argv.slice(2);
if (!input) throw new Error("Usage: npm run examples:import -- <reviewed-live-report.json> [certificate]");
const report = JSON.parse(await readFile(input, "utf8"));
const templateIds = ["general-discovery", "credit-risk-review"];
const cases = ["3389", "58281", "18053", "3510", "sparse"].flatMap(fixture =>
  templateIds.map(engagement => `${fixture}:${engagement}`)).sort();
const scenarios = report.scenarios ?? [];
if (report.mode !== "live" || report.promptVersion !== meetingConfig.promptVersion || report.model !== meetingConfig.model
    || JSON.stringify(scenarios.map(row => `${row.fixture}:${row.engagement}`).sort()) !== JSON.stringify(cases)
    || scenarios.some(row => row.httpStatus !== 200 || row.result?.telemetry?.mode !== "live"
      || row.result.telemetry.promptVersion !== meetingConfig.promptVersion || row.result.telemetry.model !== meetingConfig.model
      || (row.fixture === "sparse"
        ? row.result.output?.status !== "abstain" || row.result.telemetry.modelCalls !== 0
        : row.result.output?.status !== "ready" || row.result.telemetry.modelCalls !== 1)
      || !Array.isArray(row.practitionerReview?.hardFailures) || row.practitionerReview.hardFailures.length !== 0)) {
  throw new Error("A complete, successful live matrix and an explicit zero-hard-failure review are required.");
}
const passes = review => ["groundingScore", "meetingUsefulnessScore"].every(key =>
  Number.isInteger(review[key]) && review[key] >= 4 && review[key] <= 5);
if (scenarios.some(row => ["groundingScore", "meetingUsefulnessScore"].some(key =>
  !Number.isInteger(row.practitionerReview[key]) || row.practitionerReview[key] < 1 || row.practitionerReview[key] > 5)) ||
    scenarios.filter(row => passes(row.practitionerReview)).length < 8) {
  throw new Error("The practitioner matrix must be fully scored and meet the rubric.");
}
const chosen = scenarios.filter(row => row.fixture === certificate);
if (chosen.length !== 2 || chosen.some(row =>
  row.practitionerReview.approvedForPublication !== true || !passes(row.practitionerReview))) {
  throw new Error("Both examples for the chosen public bank need explicit practitioner publication approval.");
}
const { snapshot } = await loadFixture(certificate);
const example = { certificate, snapshot, recordings: chosen.map(row => row.result) };
await recordedBrief(example);
await writeFile(new URL("../src/approved-examples.ts", import.meta.url),
  'import type { RecordedExample } from "./recorded-examples.js";\n\n' +
  "// Imported from a reviewed live evaluation. Regenerate using examples:import.\n" +
  `export const approvedExamples: readonly RecordedExample[] = ${JSON.stringify([example], null, 2)};\n`);
console.log(`Imported two reviewed recordings for CERT ${certificate}.`);
