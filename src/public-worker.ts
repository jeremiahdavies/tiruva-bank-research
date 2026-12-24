import { BankFindClient } from "./bankfind.js";
import { approvedExamples } from "./approved-examples.js";
import { exampleSummary, recordedBrief } from "./recorded-examples.js";
import type { RecordedExample } from "./recorded-examples.js";
import { createApi, failure, json } from "./worker.js";

type BankSource = Parameters<typeof createApi>[0];
type RateLimiter = { limit: (options: { key: string }) => Promise<{ success: boolean }> };
type PublicEnv = { FDIC_LIMIT?: RateLimiter };

export function createPublicApi(source: BankSource, examples: readonly RecordedExample[] = approvedExamples) {
  const facts = createApi(source, undefined, { publicMode: true });
  return {
    async fetch(request: Request, env: PublicEnv): Promise<Response> {
      const url = new URL(request.url);
      if (url.pathname === "/api/meeting-prep") {
        return failure("recorded-only", "Paid meeting preparation is available in private local mode.", 403);
      }
      if (url.pathname === "/api/examples") {
        if (request.method !== "GET") return failure("method", "Use GET for this endpoint.", 405, { Allow: "GET" });
        const cert = url.searchParams.get("cert");
        if (cert === null) return json({ examples: examples.map(exampleSummary) });
        const example = examples.find(item => item.certificate === cert);
        if (!example) return failure("not-found", "No reviewed example is available for this institution.", 404);
        try {
          return json(await recordedBrief(example));
        } catch {
          return failure("example-unavailable", "The recorded output does not match its frozen brief.", 503);
        }
      }
      if ((url.pathname === "/api/banks" || url.pathname === "/api/brief") && request.method === "GET") {
        if (!env.FDIC_LIMIT) return failure("rate-limit-unavailable", "Live bank lookups are temporarily unavailable.", 503);
        try {
          // Cloudflare supplies this header at ingress. The fallback shares a single budget.
          const key = request.headers.get("CF-Connecting-IP") || "unknown";
          const { success } = await env.FDIC_LIMIT.limit({ key });
          if (!success) return failure("rate-limit", "Too many bank lookups. Try again in a minute.", 429, { "Retry-After": "60" });
        } catch {
          return failure("rate-limit-unavailable", "Live bank lookups are temporarily unavailable.", 503);
        }
      }
      return facts.fetch(request);
    },
  };
}

export default createPublicApi(new BankFindClient((input, init) => fetch(input, init)));
