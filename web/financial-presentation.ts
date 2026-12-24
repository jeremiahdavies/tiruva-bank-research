import type { Basis, MetricId } from "../src/metrics.js";

export const groups: readonly { id: string; label: string; metrics: readonly MetricId[] }[] = [
  { id: "balance-sheet", label: "Balance sheet", metrics: ["assets", "deposits", "grossLoans"] },
  { id: "capital", label: "Capital", metrics: ["tier1Leverage", "totalRiskBasedCapital"] },
  { id: "asset-quality", label: "Asset quality", metrics: [
    "noncurrentBalance", "noncurrentRatio", "allowance", "allowanceCoverage", "netChargeOffYtd", "netChargeOffQuarter",
  ] },
  { id: "earnings", label: "Earnings", metrics: [
    "roaa", "roae", "nimYtd", "nimQuarter", "efficiencyYtd", "efficiencyQuarter",
  ] },
  { id: "funding", label: "Funding", metrics: [
    "netLoansToDeposits", "brokeredDeposits", "brokeredDepositShare", "fhlbAdvances",
  ] },
  { id: "loan-portfolio", label: "Loan portfolio", metrics: [
    "construction", "constructionShare", "multifamily", "multifamilyShare", "nonfarm", "nonfarmShare",
    "ownerOccupied", "ownerOccupiedShare", "otherNonfarm", "otherNonfarmShare", "residential", "residentialShare",
    "commercialIndustrial", "commercialIndustrialShare", "consumer", "consumerShare",
    "agriculture", "agricultureShare", "farmland", "farmlandShare",
  ] },
];

export const basisLabels: Record<Basis, string> = {
  "quarter end": "Quarter-end",
  "annualized YTD": "YTD ann.",
  "annualized quarter": "Quarter ann.",
  YTD: "YTD",
  quarter: "Quarter",
};

const construction = "Construction and land development loans secured by domestic real estate, including residential construction.";
const multifamily = "Loans secured by domestic residential properties with five or more units.";
const nonfarm = "Domestic loans secured by nonfarm nonresidential properties, including owner-occupied properties.";
const ownerOccupied = "Owner-occupied loans within nonfarm nonresidential. This balance is included in its parent category.";
const otherNonfarm = "Loans secured by other nonfarm nonresidential properties. This balance is included in its parent category.";
const residential = "Domestic loans secured by 1–4 family homes, including open-end and revolving balances.";
const commercial = "Commercial and industrial loans, excluding loans secured by real estate.";
const consumer = "Household, family, and personal loans to individuals, including credit card balances.";
const agriculture = "Loans for agricultural production and other loans to farmers. Farmland-secured loans are a separate category.";
const farmland = "Domestic loans secured by farmland.";
const chargeOff = "Gross loan and lease charge-offs less recoveries, annualized and divided by average loans and leases.";
const margin = "Annualized interest income less interest expense, divided by average earning assets.";
const efficiency = "Noninterest expense less amortization of intangible assets, divided by net interest income plus noninterest income.";

export const definitions: Record<MetricId, string> = {
  assets: "Consolidated bank balance-sheet assets. Excludes off-balance-sheet exposures.",
  deposits: "Domestic and foreign office deposits. Includes transaction, savings, and time deposits.",
  grossLoans: "Total loans and lease financing receivables before allowance, net of unearned income.",
  tier1Leverage: "Tier 1 capital relative to adjusted average assets for regulatory leverage purposes.",
  totalRiskBasedCapital: "Total capital relative to adjusted risk-weighted assets. Inapplicable for a Community Bank Leverage Ratio election.",
  noncurrentBalance: "Loans and leases in nonaccrual status plus balances 90 or more days past due and still accruing.",
  noncurrentRatio: "Noncurrent loans and leases divided by FDIC-adjusted gross loans and leases.",
  netChargeOffYtd: chargeOff,
  netChargeOffQuarter: chargeOff,
  allowance: "FDIC-adjusted loan loss allowance. For CECL adopters, it includes allowance for credit losses on loans and leases held for investment and allocated transfer risk.",
  allowanceCoverage: "Adjusted loan loss allowance divided by noncurrent loans and leases. A small denominator can amplify changes.",
  roaa: "Annualized consolidated net income divided by FDIC average total assets.",
  roae: "Annualized consolidated net income divided by average total equity.",
  nimYtd: margin,
  nimQuarter: margin,
  efficiencyYtd: efficiency,
  efficiencyQuarter: efficiency,
  netLoansToDeposits: "Loans and leases net of unearned income, allowances, and reserves, divided by total deposits.",
  brokeredDeposits: "Domestic deposits obtained through a deposit broker, directly or indirectly.",
  brokeredDepositShare: "Domestic brokered deposits as a share of total domestic deposits.",
  fhlbAdvances: "Outstanding borrowings from Federal Home Loan Banks.",
  construction, constructionShare: construction,
  multifamily, multifamilyShare: multifamily,
  nonfarm, nonfarmShare: nonfarm,
  ownerOccupied, ownerOccupiedShare: ownerOccupied,
  otherNonfarm, otherNonfarmShare: otherNonfarm,
  residential, residentialShare: residential,
  commercialIndustrial: commercial, commercialIndustrialShare: commercial,
  consumer, consumerShare: consumer,
  agriculture, agricultureShare: agriculture,
  farmland, farmlandShare: farmland,
};

export const fieldGuide = "https://api.fdic.gov/banks/docs/risview_properties.yaml";
