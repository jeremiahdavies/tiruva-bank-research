import { buildBrief } from "../dist/src/brief.js";
import { loadFixture } from "../dist/src/fixtures.js";
import { provisionalThresholds } from "../dist/src/signal-config.js";
import { developmentLimit, evaluateDevelopments } from "../dist/src/signals.js";

const coverageAlternatives = [
  { label: "0.15% noncurrent share", thresholds: { allowanceMinNoncurrentPercent: 0.15 } },
  { label: "0.25% noncurrent share", thresholds: { allowanceMinNoncurrentPercent: 0.25 } },
  { label: "0.10% noncurrent share plus $1 million", thresholds: { allowanceMinNoncurrentK: 1000 } },
  { label: "Rank coverage by magnitude", grouping: { prioritizeCoverage: true } },
];
const reports = [];
for (const name of ["3389", "58281", "18053", "3510", "sparse"]) {
  const { snapshot, certificate } = await loadFixture(name);
  const brief = buildBrief(snapshot, certificate);
  const evaluation = evaluateDevelopments(brief);
  const alternatives = coverageAlternatives.map(({ label, thresholds, grouping }) => {
    const results = evaluateDevelopments(brief, { ...provisionalThresholds, ...thresholds }, grouping);
    return {
      label,
      qualifiedCoverage: results.decisions.filter(d => d.metric === "allowanceCoverage" && d.status === "qualified"),
      creditLead: results.rankings["credit-risk-review"].find(group => group.topic === "credit")?.lead ?? null,
    };
  });
  reports.push({
    name, bank: brief.institution.name, limit: developmentLimit, ...evaluation,
    factsById: Object.fromEntries(brief.quarters.flatMap(q => [...q.facts.values()].map(fact => [fact.id, fact]))),
    alternatives,
  });
}
console.log(JSON.stringify({ thresholds: provisionalThresholds, reports }, null, 2));
