import "server-only";
import type { z } from "zod";
import {
  MEANINGS_INSTRUCTIONS,
  MEANINGS_REPLY_SCHEMA,
  MeaningsReply,
  PLAN_REPLY_SCHEMA,
  PlanReply,
  SYSTEM_INSTRUCTIONS,
} from "../agent/schema";

const PROVIDER = "https://generativelanguage.googleapis.com/v1beta/models";
export const MODEL_TIMEOUT_MS = 120_000;

export type ModelOutcome<T> =
  | { ok: true; reply: T; model: string; tokens: number }
  | { ok: false; status: 502 | 503 | 504; message: string };

type ProviderReply = {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  usageMetadata?: { totalTokenCount?: number };
};

/**
 * Sends the browser's body as the user message, unchanged, and fixed instructions as the
 * system message. The two are never joined into one string.
 */
async function callModel<T>(
  userMessage: string,
  instructions: string,
  responseSchema: object,
  parser: z.ZodType<T>,
): Promise<ModelOutcome<T>> {
  const key = process.env.MODEL_API_KEY;
  const model = process.env.MODEL_ID;
  if (!key || !model) return { ok: false, status: 503, message: "Asking is not set up on this server yet." };

  let response: Response;
  try {
    response = await fetch(`${PROVIDER}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      // The key travels in a header, never in the URL.
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [{ role: "user", parts: [{ text: userMessage }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema },
      }),
      signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return timedOut
      ? { ok: false, status: 504, message: "The model took longer than two minutes, so the request was stopped." }
      : { ok: false, status: 502, message: "The model could not be reached." };
  }

  // Log the shape of a failure, never a body (BUILD.md §9).
  if (!response.ok) {
    console.error(`ask: model responded ${response.status}`);
    if (response.status === 429) {
      return { ok: false, status: 503, message: "The model's free quota is used up for now. Try again later." };
    }
    if (response.status === 503) {
      return { ok: false, status: 503, message: "The model is busy right now. Try again in a minute." };
    }
    return { ok: false, status: 502, message: `The model refused the request (HTTP ${response.status}).` };
  }

  const json = (await response.json().catch(() => null)) as ProviderReply | null;
  const candidate = json?.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  const reply = parser.safeParse(parsed);
  if (!reply.success) {
    console.error(`ask: model reply did not match the schema (finish: ${candidate?.finishReason ?? "none"})`);
    return { ok: false, status: 502, message: "The model's reply did not match the expected shape, so nothing was used." };
  }
  return { ok: true, reply: reply.data, model, tokens: json?.usageMetadata?.totalTokenCount ?? 0 };
}

export const planWithModel = (userMessage: string) =>
  callModel(userMessage, SYSTEM_INSTRUCTIONS, PLAN_REPLY_SCHEMA, PlanReply);

export const meaningsWithModel = (userMessage: string) =>
  callModel(userMessage, MEANINGS_INSTRUCTIONS, MEANINGS_REPLY_SCHEMA, MeaningsReply);
