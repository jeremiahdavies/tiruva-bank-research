import type { MetricId } from "./metrics.js";

export const topicLabels = {
  growth: "Balance sheet growth",
  funding: "Funding",
  earnings: "Earnings",
  capital: "Capital",
  credit: "Asset quality",
  portfolio: "Loan portfolio mix",
};
export type Topic = keyof typeof topicLabels;

export const engagements = {
  "general-discovery": {
    label: "General Discovery",
    priorities: ["growth", "funding", "earnings", "capital", "credit", "portfolio"],
  },
  "credit-risk-review": {
    label: "Credit Risk Review",
    priorities: ["credit", "portfolio", "growth", "capital", "funding", "earnings"],
  },
} as const satisfies Record<string, { label: string; priorities: readonly Topic[] }>;
export type Engagement = keyof typeof engagements;

export const ratioTopics = {
  tier1Leverage: "capital", totalRiskBasedCapital: "capital", noncurrentRatio: "credit",
  allowanceCoverage: "credit", netChargeOffYtd: "credit", netChargeOffQuarter: "credit",
  roaa: "earnings", roae: "earnings", nimYtd: "earnings", nimQuarter: "earnings",
  efficiencyYtd: "earnings", efficiencyQuarter: "earnings", netLoansToDeposits: "funding",
} as const satisfies Partial<Record<MetricId, Topic>>;
export type RatioMetric = keyof typeof ratioTopics;

export const unresolvedRatios = [
  "netChargeOffQuarter", "roae", "nimYtd", "nimQuarter", "efficiencyYtd", "efficiencyQuarter",
] as const satisfies readonly RatioMetric[];

export interface SignalThresholds {
  readonly growth: { readonly YoY: number; readonly QoQ: number };
  readonly ratios: Readonly<Record<RatioMetric, number>>;
  readonly fundingAssetPercent: number;
  readonly allowanceMinNoncurrentPercent: number;
  readonly allowanceMinNoncurrentK: number;
  readonly growthDivergencePoints: number;
  readonly portfolioPoints: number;
  readonly portfolioLoanPercent: number;
}

export const provisionalThresholds: SignalThresholds = {
  growth: { YoY: 5, QoQ: 3 },
  ratios: {
    tier1Leverage: 0.25, totalRiskBasedCapital: 0.25, noncurrentRatio: 0.25,
    allowanceCoverage: 20, netChargeOffYtd: 0.10, netChargeOffQuarter: 0.10,
    roaa: 0.25, roae: 1, nimYtd: 0.25, nimQuarter: 0.25,
    efficiencyYtd: 2, efficiencyQuarter: 2, netLoansToDeposits: 2,
  },
  fundingAssetPercent: 1,
  allowanceMinNoncurrentPercent: 0.10,
  allowanceMinNoncurrentK: 0,
  growthDivergencePoints: 5,
  portfolioPoints: 2,
  portfolioLoanPercent: 0.5,
};
