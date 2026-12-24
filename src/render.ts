import type { Brief } from "./brief.js";
import { metricIds, metrics } from "./metrics.js";
import type { MetricId } from "./metrics.js";

const twoDecimals = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "exceptZero",
});

export function formatNumber(value: number): string {
  return twoDecimals.format(Object.is(value, -0) ? 0 : value);
}

export function renderBrief(brief: Brief): string {
  const bank = brief.institution;
  const lines = [
    `# ${bank.name}${brief.synthetic ? " (synthetic fixture)" : ""} — factual brief`, "",
    `- FDIC CERT ${bank.certificate}${bank.bankRssd ? ` · bank RSSD ${bank.bankRssd}` : ""}`,
    `- Location: ${[bank.city, bank.state].filter(Boolean).join(", ") || "Unavailable"}`,
    `- Primary federal regulator: ${bank.regulator ?? "Unavailable"}`,
    `- Regulatory top holder: ${bank.topHolder ? bank.topHolder.name + (bank.topHolder.rssd ? ` (RSSD ${bank.topHolder.rssd})` : "") : "No verified holder supplied"}`,
    "", "## Financials", "",
    "Amounts displayed in USD millions. Shares of gross loans use the bank-wide denominator. Nonfarm occupancy rows are components.",
    "Changes use the latest quarter and exact comparison dates. Growth is shown in % and ratio changes in percentage points (pp).", "",
  ];

  const dates = brief.quarters.map(q => `${q.date.slice(0, 4)}-${q.date.slice(4, 6)}-${q.date.slice(6)}`);
  if (dates.length) {
    lines.push(`| Metric | Basis | ${dates.join(" | ")} | Latest YoY | Latest QoQ |`,
      `|---|---|${dates.map(() => "---:").join("|")}|---:|---:|`);
    for (const id of metricIds) {
      const metric = metrics[id];
      const values = brief.quarters.map(q => {
        const fact = q.facts.get(id);
        if (!fact || fact.status !== "available") return fact?.status === "inapplicable" ? "N/A" : "—";
        return metric.unit === "%" ? `${formatNumber(fact.value)}%` : formatNumber(fact.value / 1000);
      });
      const changes = (["YoY", "QoQ"] as const).map(period => {
        const change = brief.comparisons.find(c => c.metric === id && c.period === period);
        if (change?.status !== "available") return "—";
        return signed.format(change.value) + (change.unit === "%" ? "%" : " pp");
      });
      lines.push(`| ${metric.parent ? "↳ " : ""}${metric.label} | ${metric.basis} | ${[...values, ...changes].join(" | ")} |`);
    }
  }
  lines.push("", "## Coverage and checks", "",
    "- An em dash marks a missing, invalid, unverified, or unsupported comparison. N/A marks an inapplicable filing measure.");
  for (const note of brief.notes) lines.push(`- ${note}`);
  for (const q of brief.quarters) {
    if (q.state !== "reported") {
      lines.push(`- ${q.date}: ${q.state === "missing" ? "No row supplied." : "Conflicting rows withheld."}`);
      continue;
    }
    if (q.cblr === 1) lines.push(`- ${q.date}: CBLR elected. Total risk-based capital ratio is inapplicable.`);
    if (q.occupancyResidual && q.occupancyResidual.value !== 0) {
      lines.push(`- ${q.date}: Nonfarm balance less occupancy components = ${formatNumber(q.occupancyResidual.value)} USD thousands.`);
    }
    for (const fact of q.facts.values()) {
      if (fact.status === "available" || fact.status === "inapplicable") continue;
      lines.push(`- ${q.date} · ${metrics[fact.metric].label} (${fact.basis}): ${fact.reason}.`);
    }
  }
  lines.push("", "## Source metadata", "");
  for (const [label, source] of [["Institution", brief.institutionSource], ["Financials", brief.financialSource]] as const) {
    lines.push(`- ${label} · retrieved ${source.retrievedAt}${source.index ? ` · ${source.index}` : ""} · ${source.url}`);
  }
  lines.push("", "## Financial field map", "", "| Metric | Source fields |",
    "|---|---|", ...metricIds.map((id: MetricId) => `| ${metrics[id].label} (${metrics[id].basis}) | ${metrics[id].fields.join(", ")} |`), "");
  return lines.join("\n");
}
