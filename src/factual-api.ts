import { BankFindError } from "./bankfind.js";
import type { BankFindClient } from "./bankfind.js";
import { buildBrief } from "./brief.js";
import { snapshotId, toWire } from "./brief-wire.js";
import type { Engagement } from "./signal-config.js";
import type { MeetingOutput, MeetingProvider, MeetingTelemetry } from "./meeting-prep.js";

export type BankSource = Pick<BankFindClient, "searchActiveBanks" | "loadBank">;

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
  analysis?: { id: string; frozenSnapshotId: string; generatedAt: string; reused: boolean };
};

export function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Cache-Control", "no-store");
  return Response.json(body, { status, headers: responseHeaders });
}

export function failure(code: string, message: string, status: number, headers?: HeadersInit): Response {
  return json({ error: { code, message } }, status, headers);
}

export function factualError(error: unknown, path: string) {
  if (error instanceof BankFindError) {
    if (error.code === "input") return failure(error.code, error.message, 400);
    if (error.code === "institution") return failure(error.code, error.message, 404);
    return failure(error.code, error.message, 502);
  }
  console.error(JSON.stringify({ event: "brief_api_error", path }));
  return failure("internal", "The request could not be completed. Try again.", 500);
}

export function createFactualApi(source: BankSource, meetingPrepMode: BriefResponse["meetingPrepMode"]) {
  return {
    async fetch(request: Request): Promise<Response> {
      const { pathname, searchParams } = new URL(request.url);
      if (pathname !== "/api/banks" && pathname !== "/api/brief") {
        return failure("not-found", "This endpoint does not exist.", 404);
      }
      if (request.method !== "GET") return failure("method", "Use GET for this endpoint.", 405, { Allow: "GET" });
      try {
        if (pathname === "/api/banks") {
          return json(await source.searchActiveBanks(searchParams.get("q") ?? "", searchParams.get("state") || undefined));
        }
        const cert = searchParams.get("cert") ?? "";
        const wire = toWire(buildBrief(await source.loadBank(cert), cert));
        return json({ ...wire, snapshotId: await snapshotId(wire), meetingPrepMode } satisfies BriefResponse);
      } catch (error) {
        return factualError(error, pathname);
      }
    },
  };
}
