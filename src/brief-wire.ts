import type { Brief } from "./brief.js";
import { developmentLimit, evaluateDevelopments } from "./signals.js";
import type { Development } from "./signals.js";
import type { Engagement, Topic } from "./signal-config.js";

export function toWire(brief: Brief) {
  const { decisions, rankings } = evaluateDevelopments(brief);
  const groups: Partial<Record<Topic, Development>> = Object.fromEntries(
    rankings["general-discovery"].map(group => [group.topic, group]),
  );
  return {
    developments: {
      groups,
      rankings: {
        "general-discovery": rankings["general-discovery"].slice(0, developmentLimit).map(group => group.topic),
        "credit-risk-review": rankings["credit-risk-review"].slice(0, developmentLimit).map(group => group.topic),
      },
      coverageSafeguards: decisions.flatMap(decision =>
        decision.status === "withheld" && decision.metric === "allowanceCoverage"
          ? [{ date: decision.date, previousDate: decision.previousDate, checks: decision.checks ?? [] }]
          : []),
    },
    ...brief,
    quarters: brief.quarters.map(quarter => ({ ...quarter, facts: Object.fromEntries(quarter.facts) })),
  };
}

export async function snapshotId(wire: ReturnType<typeof toWire>) {
  // Retrieval time changes on every lookup. All evidence, values, index IDs and rankings remain bound.
  const content = JSON.stringify(wire, (key, value: unknown) => key === "retrievedAt" ? undefined : value);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content)));
  return Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
}

export function selectedDevelopments(wire: ReturnType<typeof toWire>, engagement: Engagement) {
  return wire.developments.rankings[engagement].flatMap(topic => {
    const group = wire.developments.groups[topic];
    return group ? [group] : [];
  });
}
