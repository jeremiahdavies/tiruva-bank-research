import type { MeetingOutput, MeetingProvider } from "../src/meeting-prep.js";

export const mockMeeting: MeetingProvider = {
  mode: "mocked",
  async generate(evidence, engagement) {
    const { evidence: facts } = JSON.parse(evidence) as { evidence: { id: string }[] };
    const ids = (...metrics: string[]) => {
      const matches = metrics.flatMap(metric => facts.find(fact => fact.id.endsWith(`:${metric}`))?.id ?? []);
      return matches.length ? matches : facts.slice(0, 1).map(fact => fact.id);
    };
    const credit = engagement === "credit-risk-review";
    const loanAndDeposit = ids("20260630:grossLoans", "20260930:grossLoans", "20260630:deposits", "20260930:deposits");
    const funding = ids("20260630:deposits", "20260930:deposits", "20250930:fhlbAdvances", "20260930:fhlbAdvances");
    const creditDivergence = ids("20250930:noncurrentRatio", "20260930:noncurrentRatio", "20250930:netChargeOffYtd", "20260930:netChargeOffYtd");
    const portfolio = ids("20250930:nonfarmShare", "20260930:nonfarmShare");
    const output: MeetingOutput = {
      status: "ready", reason: "none",
      explanations: credit ? [
        { text: "One possibility is that a few relationships drove the increase in noncurrent loans. Ask for migration detail to distinguish concentration from broader deterioration.", evidence_ids: creditDivergence },
      ] : [
        { text: "One possibility is that advance usage bridged a timing gap between loan funding and deposit inflows. A funding roll-forward could distinguish a timing gap from a lasting change in funding mix.", evidence_ids: funding },
      ],
      managementQuestions: credit ? [
        { text: "Which loan segments accounted for the noncurrent increase, and how did management distinguish migration from realized losses?", evidence_ids: creditDivergence },
        { text: "What, if anything, changed in underwriting or monitoring as the share of nonfarm nonresidential loans rose?", evidence_ids: portfolio },
      ] : [
        { text: "How did management decide how much loan growth to fund with advances, if any, as deposits declined?", evidence_ids: loanAndDeposit },
      ],
      documentRequests: credit ? [
        { text: "Request noncurrent loan migration by segment with charge-off and recovery reconciliation.", evidence_ids: creditDivergence },
      ] : [
        { text: "Request a quarterly liquidity bridge showing loan fundings, deposit movements, and advance maturities.", evidence_ids: funding },
      ],
      furtherResearch: credit ? [
        { text: "Compare public delinquency schedules by loan category to determine which segments warrant follow-up.", evidence_ids: ids("20250930:noncurrentRatio", "20260930:noncurrentRatio", "20250930:nonfarmShare", "20260930:nonfarmShare") },
      ] : [
        { text: "Check public funding disclosures for maturity concentration and available collateral for advances.", evidence_ids: ids("20250930:fhlbAdvances", "20260930:fhlbAdvances") },
      ],
    };
    if (!facts.some(fact => fact.id.startsWith("3389:"))) {
      output.explanations = [];
      output.documentRequests = [];
      output.furtherResearch = [];
      output.managementQuestions = [{
        text: credit
          ? "What information would distinguish borrower migration from a change in the portfolio mix for this observation?"
          : "What internal reconciliation would explain the timing and composition of this reported change?",
        evidence_ids: facts.slice(0, 2).map(fact => fact.id),
      }];
    }
    return { status: "completed", usage: { inputTokens: 1600, cachedInputTokens: 0, outputTokens: 300 }, text: JSON.stringify(output) };
  },
};
