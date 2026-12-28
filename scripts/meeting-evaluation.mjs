import { writeFile } from "node:fs/promises";
import { loadFixture } from "../dist/src/fixtures.js";
import { meetingConfig } from "../dist/src/meeting-config.js";
import { createOpenAiProvider } from "../dist/src/openai.js";
import { createApi } from "../dist/src/worker.js";

const [mode, path] = process.argv.slice(2);
if ((mode !== "--mock" && mode !== "--live") || !path) {
  throw new Error("Usage: npm run meeting:evaluate -- --mock|--live <output.json>");
}
const key = mode === "--live" ? process.env.OPENAI_API_KEY?.trim() : "";
if (mode === "--live" && !key) throw new Error("OPENAI_API_KEY is required for live evaluation.");
const upstream = key ? createOpenAiProvider(key) : (await import("../browser-test/mock-meeting.ts")).mockMeeting;
let providerResult = null;
const provider = { ...upstream, async generate(...args) {
  const start = performance.now();
  try {
    const result = await upstream.generate(...args);
    providerResult = { ...result, latencyMs: Math.round(performance.now() - start) };
    return result;
  } catch (error) {
    providerResult = { status: "transport-error", latencyMs: Math.round(performance.now() - start) };
    throw error;
  }
} };
const report = {
  mode: provider.mode, runAt: new Date().toISOString(), model: meetingConfig.model,
  promptVersion: meetingConfig.promptVersion, scenarios: [],
};
const save = flag => writeFile(path, JSON.stringify(report, null, 2) + "\n", { flag, mode: 0o600 });
await save("wx");

for (const fixture of ["3389", "58281", "18053", "3510", "sparse"]) {
  const { snapshot, certificate } = await loadFixture(fixture);
  const api = createApi({
    async loadBank(cert) {
      if (cert !== certificate) throw new Error("Unexpected certificate");
      return snapshot;
    },
    async searchActiveBanks() { throw new Error("Unexpected search"); },
  }, provider, { offlineEvaluation: true });
  const origin = "https://local.example";
  const startBrief = performance.now();
  const factual = await api.fetch(new Request(`${origin}/api/brief?cert=${certificate}`));
  const brief = await factual.json();
  const factualMs = Math.round(performance.now() - startBrief);
  if (!factual.ok) throw new Error(`Unable to load fixture ${fixture}`);
  const facts = Object.assign({}, ...brief.quarters.map(q => q.facts && Object.fromEntries(
    Object.values(q.facts).map(fact => [fact.id, fact]),
  )));
  for (const engagement of ["general-discovery", "credit-risk-review"]) {
    const query = new URLSearchParams({ cert: certificate, snapshot: brief.snapshotId, engagement });
    providerResult = null;
    const start = performance.now();
    const response = await api.fetch(new Request(`${origin}/api/meeting-prep?${query}`, { method: "POST" }));
    const result = await response.json();
    const ids = Object.values(result.output ?? {}).flatMap(value => Array.isArray(value) ? value.flatMap(item => item.evidence_ids) : []);
    report.scenarios.push({
      fixture, engagement, httpStatus: response.status, factualMs, generationMs: Math.round(performance.now() - start),
      snapshotId: brief.snapshotId, ranking: brief.developments.rankings[engagement], result,
      providerDiagnostic: providerResult,
      citedFacts: Object.fromEntries([...new Set(ids)].map(id => [id, facts[id]])),
      practitionerReview: { hardFailures: null, groundingScore: null, meetingUsefulnessScore: null, approvedForPublication: null, notes: "" },
    });
    await save("w");
  }
}
console.log(`Saved ${report.scenarios.length} ${provider.mode} scenarios to ${path}`);
if (report.scenarios.some(scenario => scenario.httpStatus !== 200)) process.exitCode = 1;
