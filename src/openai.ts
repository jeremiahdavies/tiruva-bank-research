import { readRecord } from "./bankfind.js";
import { meetingConfig, meetingInstructions, meetingTemplates } from "./meeting-config.js";
import { meetingSchema } from "./meeting-prep.js";
import type { MeetingProvider, ProviderResult, Usage } from "./meeting-prep.js";

export const responsesUrl = "https://api.openai.com/v1/responses";

function tokenCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function readUsage(raw: unknown): Usage | null {
  if (!readRecord(raw) || !tokenCount(raw.input_tokens) || !tokenCount(raw.output_tokens)) return null;
  const cached = readRecord(raw.input_tokens_details) ? raw.input_tokens_details.cached_tokens : undefined;
  return { inputTokens: raw.input_tokens, outputTokens: raw.output_tokens,
    cachedInputTokens: tokenCount(cached) ? Math.min(cached, raw.input_tokens) : 0 };
}

export function createOpenAiProvider(apiKey: string, send: typeof fetch = (input, init) => fetch(input, init)): MeetingProvider {
  return {
    mode: "live",
    async generate(evidence, engagement, signal, evidenceIds): Promise<ProviderResult> {
      const response = await send(responsesUrl, {
        method: "POST", redirect: "manual", signal,
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: meetingConfig.model, store: false, max_output_tokens: meetingConfig.maxOutputTokens,
          instructions: `${meetingInstructions}\nEngagement focus: ${meetingTemplates[engagement]}`,
          input: evidence,
          text: { format: { type: "json_schema", name: "meeting_prep", strict: true, schema: meetingSchema(evidenceIds) } },
        }),
      });
      if (!response.ok) throw new Error("Provider HTTP error");
      const payload: unknown = await response.json();
      if (!readRecord(payload)) return { text: null, usage: null, status: "incomplete" };
      const usage = readUsage(payload.usage);
      if (payload.status !== "completed" || !Array.isArray(payload.output)) return { text: null, usage, status: "incomplete" };
      const parts = (payload.output as unknown[]).flatMap(item =>
        readRecord(item) && item.type === "message" && item.role === "assistant" && Array.isArray(item.content)
          ? item.content as unknown[] : []);
      if (parts.some(part => readRecord(part) && part.type === "refusal")) return { text: null, usage, status: "refused" };
      const texts = parts.flatMap(part =>
        readRecord(part) && part.type === "output_text" && typeof part.text === "string" ? [part.text] : []);
      return { text: texts.length === 1 ? texts[0] ?? null : null, usage, status: "completed" };
    },
  };
}
