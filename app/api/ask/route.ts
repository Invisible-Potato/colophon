import { byteLength } from "@/lib/agent/payload";
import {
  AskRequest,
  MAX_REQUEST_BYTES,
  MEANINGS_PROMPT_VERSION,
  NAMES_PROMPT_VERSION,
  PROMPT_VERSION,
  type AskResponse,
  type MeaningsResponse,
  type NamesResponse,
} from "@/lib/agent/schema";
import { meaningsWithModel, namesWithModel, planWithModel } from "@/lib/server/model";
import { takeRequest } from "@/lib/server/ratelimit";

/** In seconds. Longer than the two minutes the model may take, so a slow model gets its own message, not the host's. */
export const maxDuration = 150;

const reply = (body: AskResponse | MeaningsResponse | NamesResponse, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

const refuse = (error: string, status: number) => reply({ ok: false, error }, status);

/**
 * The model call. In order: size, shape, the shared rate limit, then the model.
 * The body is never logged, and it contains no row values by construction (rule 3).
 */
export async function POST(request: Request) {
  // Refuse a declared oversize body before reading it, then check what actually arrived.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_REQUEST_BYTES) {
    return refuse("That request is too large.", 413);
  }
  const text = await request.text();
  if (byteLength(text) > MAX_REQUEST_BYTES) return refuse("That request is too large.", 413);

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return refuse("That request is not valid JSON.", 400);
  }
  // Strict shapes: a body with a "rows" key, or any field not listed, is refused outright.
  const parsed = AskRequest.safeParse(json);
  if (!parsed.success) return refuse("That request does not have the expected shape.", 400);

  const limit = await takeRequest(request);
  if (!limit.ok) return refuse(limit.message, limit.status);

  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);

  // The text the browser sent is forwarded as it is, so the Sent records show the real bytes.
  if (parsed.data.purpose === "meanings") {
    const outcome = await meaningsWithModel(text);
    if (!outcome.ok) return refuse(outcome.message, outcome.status);
    return reply({
      ok: true,
      meanings: outcome.reply.meanings,
      model: outcome.model,
      tokens: outcome.tokens,
      ms: elapsed(),
      promptVersion: MEANINGS_PROMPT_VERSION,
      remaining: limit.remaining,
    });
  }

  if (parsed.data.purpose === "names") {
    const outcome = await namesWithModel(text);
    if (!outcome.ok) return refuse(outcome.message, outcome.status);
    return reply({
      ok: true,
      found: outcome.reply.found,
      model: outcome.model,
      tokens: outcome.tokens,
      ms: elapsed(),
      promptVersion: NAMES_PROMPT_VERSION,
      remaining: limit.remaining,
    });
  }

  const outcome = await planWithModel(text);
  if (!outcome.ok) return refuse(outcome.message, outcome.status);
  return reply({
    ok: true,
    reply: outcome.reply,
    model: outcome.model,
    tokens: outcome.tokens,
    ms: elapsed(),
    promptVersion: PROMPT_VERSION,
    remaining: limit.remaining,
  });
}
