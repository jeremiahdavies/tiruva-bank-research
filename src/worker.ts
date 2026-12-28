import type { D1Database } from "@cloudflare/workers-types/experimental/index.js";
import { AnalysisError, executeApprovedAnalysis } from "./analysis-execution.js";
import { prepareAnalysis } from "./analysis-input.js";
import { AnalysisStore } from "./analysis-store.js";
import { BankFindClient } from "./bankfind.js";
import { buildBrief } from "./brief.js";
import { selectedDevelopments, snapshotId, toWire } from "./brief-wire.js";
import { engagements } from "./signal-config.js";
import type { Engagement } from "./signal-config.js";
import { generateMeetingPrep, MeetingError } from "./meeting-prep.js";
import type { MeetingProvider } from "./meeting-prep.js";
import { createOpenAiProvider } from "./openai.js";

import { createFactualApi, factualError, failure, json } from "./factual-api.js";
import type { BankSource, MeetingResponse } from "./factual-api.js";

export { snapshotId, toWire } from "./brief-wire.js";
export type { BriefResponse, MeetingResponse } from "./factual-api.js";

function isEngagement(value: string): value is Engagement {
  return Object.hasOwn(engagements, value);
}

export function createApi(source: BankSource, provider?: MeetingProvider, { analysis, offlineEvaluation = false }: {
  analysis?: AnalysisStore; offlineEvaluation?: boolean;
} = {}) {
  const enabled = provider && (provider.mode === "mocked" || analysis || offlineEvaluation) ? provider : undefined;
  const factual = createFactualApi(source, enabled?.mode ?? "unconfigured");
  return {
    async fetch(request: Request): Promise<Response> {
      const url = new URL(request.url);
      if (url.pathname !== "/api/meeting-prep") return factual.fetch(request);
      if (request.method !== "POST") return failure("method", "Use POST for this endpoint.", 405, { Allow: "POST" });
      try {
        const cert = url.searchParams.get("cert") ?? "";
        const origin = request.headers.get("Origin");
        if (origin && origin !== url.origin) return failure("origin", "Use the brief to request meeting prep.", 403);
        const engagement = url.searchParams.get("engagement") ?? "";
        const requestedSnapshot = url.searchParams.get("snapshot") ?? "";
        if (!isEngagement(engagement) || !/^[0-9a-f]{64}$/.test(requestedSnapshot)) {
          return failure("input", "Select an engagement and refresh the brief before generating.", 400);
        }
        if (!enabled) return failure("unconfigured", "Meeting prep requires a configured provider. The factual brief is available.", 503);
        const brief = buildBrief(await source.loadBank(cert), cert);
        const wire = toWire(brief);
        const id = await snapshotId(wire);
        if (id !== requestedSnapshot) {
          return failure("stale", "The underlying brief changed. Refresh the brief and review it before generating again.", 409);
        }
        const input = analysis && await prepareAnalysis(brief, wire, engagement, enabled.mode);
        const result = analysis && input
          ? await executeApprovedAnalysis(analysis, input.id, input, enabled, request.signal)
          : await generateMeetingPrep(brief, selectedDevelopments(wire, engagement), engagement, enabled, request.signal);
        console.info(JSON.stringify({ event: "meeting_prep", engagement, status: result.output.status, ...result.telemetry }));
        return json({ certificate: brief.institution.certificate, engagement, snapshotId: id, ...result } satisfies MeetingResponse);
      } catch (error) {
        if (error instanceof AnalysisError) {
          return failure(error.code, error.message,
            error.code === "accounting-unavailable" ? 503 : error.code === "reservation-denied" ? 429 : 409);
        }
        if (error instanceof MeetingError) {
          const message = analysis && error.telemetry?.modelCalls
            ? "The approved attempt failed. The factual brief is still available."
            : error.message;
          return failure(error.code, message, error.code === "timeout" ? 504 : 502);
        }
        return factualError(error, url.pathname);
      }
    },
  };
}

const bankFind = new BankFindClient((input, init) => fetch(input, init));

export default {
  fetch(request: Request, env: { OPENAI_API_KEY?: string; ANALYSIS_DB?: D1Database }) {
    const key = env.OPENAI_API_KEY?.trim();
    const db = env.ANALYSIS_DB;
    return key && db
      ? createApi(bankFind, createOpenAiProvider(key), { analysis: new AnalysisStore(db) }).fetch(request)
      : createApi(bankFind).fetch(request);
  },
};
