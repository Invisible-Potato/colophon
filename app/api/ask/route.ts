import { byteLength } from "@/lib/agent/payload";
import { AskRequest, MAX_REQUEST_BYTES, PROMPT_VERSION, type AskResponse } from "@/lib/agent/schema";
import { planWithModel } from "@/lib/server/model";
import { takeRequest } from "@/lib/server/ratelimit";

const reply = (body: AskResponse, status = 200) =>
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
  if (!AskRequest.safeParse(json).success) return refuse("That request does not have the expected shape.", 400);

  const limit = await takeRequest(request);
  if (!limit.ok) return refuse(limit.message, limit.status);

  const started = performance.now();
  // The text the browser sent is forwarded as it is, so the Sent tab shows the real bytes.
  const outcome = await planWithModel(text);
  if (!outcome.ok) return refuse(outcome.message, outcome.status);

  return reply({
    ok: true,
    reply: outcome.reply,
    model: outcome.model,
    tokens: outcome.tokens,
    ms: Math.round(performance.now() - started),
    promptVersion: PROMPT_VERSION,
    remaining: limit.remaining,
  });
}
