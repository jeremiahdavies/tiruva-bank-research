import type { Engagement, Topic } from "../src/signal-config.js";
import { topicLabels } from "../src/signal-config.js";

const key = "tiruva:brief-session:v1";

export type BriefWorkspace = { engagement: Engagement; evidence: Topic[] };
export const initialWorkspace: BriefWorkspace = { engagement: "general-discovery", evidence: [] };

export type BriefSession = BriefWorkspace & {
  bank: { certificate: string; name: string };
  recorded: boolean;
  scroll: number;
  tables: Record<string, number>;
};

export function readBriefSession(): BriefSession | undefined {
  try {
    const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (navigation && navigation.type !== "reload") return;
    const saved = JSON.parse(sessionStorage.getItem(key) ?? "null") as Partial<BriefSession> | null;
    if (typeof saved?.bank?.certificate !== "string" || !/^\d{1,10}$/.test(saved.bank.certificate)
      || typeof saved.bank.name !== "string") return;
    return {
      bank: saved.bank,
      recorded: saved.recorded === true,
      engagement: saved.engagement === "credit-risk-review" ? saved.engagement : "general-discovery",
      evidence: Array.isArray(saved.evidence) ? saved.evidence.filter(topic => typeof topic === "string" && Object.hasOwn(topicLabels, topic)) : [],
      scroll: typeof saved.scroll === "number" && Number.isFinite(saved.scroll) ? Math.max(0, saved.scroll) : 0,
      tables: saved.tables && typeof saved.tables === "object" ? saved.tables : {},
    };
  } catch {
    return undefined;
  }
}

export function saveBriefSession(session?: BriefSession) {
  try {
    if (session) sessionStorage.setItem(key, JSON.stringify(session));
    else sessionStorage.removeItem(key);
  } catch {
    // The brief remains usable if the browser blocks session storage.
  }
}
