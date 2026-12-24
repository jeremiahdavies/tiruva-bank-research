export type Basis = "quarter end" | "annualized YTD" | "annualized quarter" | "YTD" | "quarter";
export type Unit = "USD thousands" | "%";

interface MetricDefinition {
  readonly label: string;
  readonly fields: readonly [string, ...string[]];
  readonly kind: "source" | "FDIC ratio" | "share";
  readonly unit: Unit;
  readonly basis: Basis;
  readonly guard?: string;
  readonly parent?: string;
}

function amount(label: string, field: string, parent?: string): MetricDefinition {
  return { label, fields: [field], kind: "source", unit: "USD thousands", basis: "quarter end",
    ...(parent ? { parent } : {}) };
}

function ratio(
  label: string,
  field: string,
  basis: Basis,
  guard?: string,
  companions: readonly string[] = [],
): MetricDefinition {
  return { label, fields: [field, ...(guard ? [guard] : []), ...companions], kind: "FDIC ratio", unit: "%",
    basis, ...(guard ? { guard } : {}) };
}

function share(label: string, field: string, denominator = "LNLSGR", parent?: string): MetricDefinition {
  return { label, fields: [field, denominator], guard: denominator, kind: "share", unit: "%",
    basis: "quarter end", ...(parent ? { parent } : {}) };
}

export const metrics = {
  assets: amount("Total assets", "ASSET"),
  deposits: amount("Total deposits", "DEP"),
  grossLoans: amount("Gross loans and leases", "LNLSGR"),
  tier1Leverage: ratio("Tier 1 leverage ratio", "RBC1AAJ", "quarter end", "AVASSETJ", ["RBCT1"]),
  totalRiskBasedCapital: ratio("Total risk-based capital ratio", "RBCRWAJ", "quarter end", "RWAJT", ["RBC", "CBLRIND"]),
  noncurrentBalance: amount("Noncurrent loans and leases", "NCLNLS"),
  noncurrentRatio: ratio("Noncurrent loans and leases / adjusted gross loans and leases", "NCLNLSR", "quarter end", "LNLSGRJ", ["NCLNLS"]),
  netChargeOffYtd: ratio("Net charge-offs / average loans and leases", "NTLNLSR", "annualized YTD", "LNLSGR5", ["NTLNLSA"]),
  netChargeOffQuarter: ratio("Net charge-offs / average loans and leases", "NTLNLSQR", "annualized quarter"),
  allowance: amount("Adjusted loan loss allowance", "LNATRESJ"),
  allowanceCoverage: ratio("Allowance / noncurrent loans and leases", "LNRESNCR", "quarter end", "NCLNLS", ["LNATRESJ"]),
  roaa: ratio("Return on average assets", "ROA", "annualized YTD", "ASSET5", ["NETINCA"]),
  roae: ratio("Return on average equity", "ROE", "annualized YTD"),
  nimYtd: ratio("Net interest margin", "NIMY", "annualized YTD", "ERNAST5", ["NIMA"]),
  nimQuarter: ratio("Net interest margin", "NIMYQ", "annualized quarter"),
  efficiencyYtd: ratio("Efficiency ratio", "EEFFR", "YTD", "IEFF", ["EEFF"]),
  efficiencyQuarter: ratio("Efficiency ratio", "EEFFQR", "quarter"),
  netLoansToDeposits: ratio("Net loans and leases / total deposits", "LNLSDEPR", "quarter end", "DEP", ["LNLSNET"]),
  brokeredDeposits: amount("Brokered deposits", "BRO"),
  brokeredDepositShare: share("Brokered deposits / domestic deposits", "BRO", "DEPDOM"),
  fhlbAdvances: amount("FHLB advances", "OTHBFHLB"),
  construction: amount("Construction and land development", "LNRECONS"),
  constructionShare: share("Construction and land development share", "LNRECONS"),
  multifamily: amount("Multifamily residential", "LNREMULT"),
  multifamilyShare: share("Multifamily residential share", "LNREMULT"),
  nonfarm: amount("Nonfarm nonresidential", "LNRENRES"),
  nonfarmShare: share("Nonfarm nonresidential share", "LNRENRES"),
  residential: amount("1–4 family residential", "LNRERES"),
  residentialShare: share("1–4 family residential share", "LNRERES"),
  commercialIndustrial: amount("Commercial and industrial", "LNCI"),
  commercialIndustrialShare: share("Commercial and industrial share", "LNCI"),
  consumer: amount("Consumer loans", "LNCON"),
  consumerShare: share("Consumer loan share", "LNCON"),
  agriculture: amount("Agricultural production and other loans to farmers", "LNAG"),
  agricultureShare: share("Agricultural production and other farm loan share", "LNAG"),
  farmland: amount("Farmland", "LNREAG"),
  farmlandShare: share("Farmland share", "LNREAG"),
  ownerOccupied: amount("Owner-occupied nonfarm nonresidential", "LNRENROW", "nonfarm"),
  ownerOccupiedShare: share("Owner-occupied nonfarm nonresidential share", "LNRENROW", "LNLSGR", "nonfarmShare"),
  otherNonfarm: amount("Other nonfarm nonresidential", "LNRENROT", "nonfarm"),
  otherNonfarmShare: share("Other nonfarm nonresidential share", "LNRENROT", "LNLSGR", "nonfarmShare"),
} satisfies Record<string, MetricDefinition>;

export type MetricId = keyof typeof metrics;
export const metricIds = Object.keys(metrics) as MetricId[];
export const financialFields = [...new Set(["CERT", "REPDTE", ...metricIds.flatMap(id => metrics[id].fields)])];
