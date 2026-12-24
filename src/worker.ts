import { BankFindClient, BankFindError } from "./bankfind.js";
import { buildBrief } from "./brief.js";
import type { Brief } from "./brief.js";
import { developmentLimit, evaluateDevelopments } from "./signals.js";
import type { Development } from "./signals.js";
import { engagements } from "./signal-config.js";
import type { Engagement, Topic } from "./signal-config.js";
import { generateMeetingPrep, MeetingError } from "./meeting-prep.js";
import type { MeetingOutput, MeetingProvider, MeetingTelemetry } from "./meeting-prep.js";
import { createOpenAiProvider } from "./openai.js";

type BankSource = Pick<BankFindClient, "searchActiveBanks" | "loadBank">;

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

export type BriefResponse = ReturnType<typeof toWire> & {
  snapshotId: string;
  meetingPrepMode: MeetingProvider["mode"] | "unconfigured" | "public" | "recorded";
  recordedMeetingPrep?: Partial<Record<Engagement, MeetingResponse>>;
};

export type MeetingResponse = {
  certificate: string;
  engagement: Engagement;
  snapshotId: string;
  output: MeetingOutput;
  telemetry: MeetingTelemetry;
};

export async function snapshotId(wire: ReturnType<typeof toWire>) {
  // Retrieval time changes on every lookup. All evidence, values, index IDs and rankings remain bound.
  const content = JSON.stringify(wire, (key, value: unknown) => key === "retrievedAt" ? undefined : value);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content)));
  return Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
}

function isEngagement(value: string): value is Engagement {
  return Object.hasOwn(engagements, value);
}

export function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Cache-Control", "no-store");
  return Response.json(body, { status, headers: responseHeaders });
}

export function failure(code: string, message: string, status: number, headers?: HeadersInit): Response {
  return json({ error: { code, message } }, status, headers);
}

export function createApi(source: BankSource, provider?: MeetingProvider, { publicMode = false } = {}) {
  return {
    async fetch(request: Request): Promise<Response> {
      const url = new URL(request.url);
      const prep = url.pathname === "/api/meeting-prep";
      if (!prep && url.pathname !== "/api/banks" && url.pathname !== "/api/brief") {
        return failure("not-found", "This endpoint does not exist.", 404);
      }
      const method = prep ? "POST" : "GET";
      if (request.method !== method) return failure("method", `Use ${method} for this endpoint.`, 405, { Allow: method });

      try {
        if (url.pathname === "/api/banks") {
          const query = url.searchParams.get("q") ?? "";
          const state = url.searchParams.get("state") || undefined;
          return json(await source.searchActiveBanks(query, state));
        }

        const cert = url.searchParams.get("cert") ?? "";
        if (!prep) {
          const wire = toWire(buildBrief(await source.loadBank(cert), cert));
          return json({ ...wire, snapshotId: await snapshotId(wire), meetingPrepMode: provider?.mode ?? (publicMode ? "public" : "unconfigured") } satisfies BriefResponse);
        }

        const origin = request.headers.get("Origin");
        if (origin && origin !== url.origin) return failure("origin", "Use the brief to request meeting prep.", 403);
        const engagement = url.searchParams.get("engagement") ?? "";
        const requestedSnapshot = url.searchParams.get("snapshot") ?? "";
        if (!isEngagement(engagement) || !/^[0-9a-f]{64}$/.test(requestedSnapshot)) {
          return failure("input", "Select an engagement and refresh the brief before generating.", 400);
        }
        if (!provider) return failure("unconfigured", "Meeting prep requires a configured provider. The factual brief is available.", 503);
        const brief = buildBrief(await source.loadBank(cert), cert);
        const wire = toWire(brief);
        const id = await snapshotId(wire);
        if (id !== requestedSnapshot) {
          return failure("stale", "The underlying brief changed. Refresh the brief and review it before generating again.", 409);
        }
        const selected = wire.developments.rankings[engagement].flatMap(topic => {
          const group = wire.developments.groups[topic];
          return group ? [group] : [];
        });
        const result = await generateMeetingPrep(brief, selected, engagement, provider, request.signal);
        console.info(JSON.stringify({ event: "meeting_prep", engagement, status: result.output.status, ...result.telemetry }));
        return json({ certificate: brief.institution.certificate, engagement, snapshotId: id, ...result } satisfies MeetingResponse);
      } catch (error) {
        if (error instanceof BankFindError) {
          if (error.code === "input") return failure(error.code, error.message, 400);
          if (error.code === "institution") return failure(error.code, error.message, 404);
          return failure(error.code, error.message, 502);
        }
        if (error instanceof MeetingError) return failure(error.code, error.message, error.code === "timeout" ? 504 : 502);
        console.error(JSON.stringify({ event: "brief_api_error", path: url.pathname }));
        return failure("internal", "The request could not be completed. Try again.", 500);
      }
    },
  };
}

const bankFind = new BankFindClient((input, init) => fetch(input, init));

export default {
  fetch(request: Request, env: { OPENAI_API_KEY?: string }) {
    const key = env.OPENAI_API_KEY?.trim();
    return createApi(bankFind, key ? createOpenAiProvider(key) : undefined).fetch(request);
  },
};
