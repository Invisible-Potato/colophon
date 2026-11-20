import "server-only";
import { createHash } from "node:crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/**
 * The shared store is the only thing that caps a serverless route: every instance counts
 * against the same keys. An in-memory counter would cap nothing (CLAUDE.md rule 11).
 */
export type LimitResult = { ok: true; remaining: number } | { ok: false; message: string; status: 429 | 503 };

const positive = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

type Limiters = { daily: Ratelimit; burst: Ratelimit; dailyLimit: number };
let limiters: Limiters | null | undefined;

function getLimiters(): Limiters | null {
  if (limiters !== undefined) return limiters;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || !process.env.DAILY_SALT) {
    limiters = null;
    return limiters;
  }
  const redis = new Redis({ url, token });
  // ASK_* settings exist so the cross-instance check can use a small limit and its own keys.
  const prefix = process.env.ASK_LIMIT_PREFIX || "ask";
  const dailyLimit = positive(process.env.ASK_DAILY_LIMIT, 25);
  limiters = {
    dailyLimit,
    daily: new Ratelimit({ redis, limiter: Ratelimit.fixedWindow(dailyLimit, "24 h"), prefix: `${prefix}:day` }),
    burst: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(positive(process.env.ASK_BURST_LIMIT, 6), "1 m"),
      prefix: `${prefix}:burst`,
    }),
  };
  return limiters;
}

/** The network address as the host reports it. Never an id the browser chose. */
function clientAddress(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

/** A salted hash, so the store never holds an address. */
export function subjectFor(request: Request) {
  return createHash("sha256")
    .update(`${clientAddress(request)}|${process.env.DAILY_SALT ?? ""}`)
    .digest("hex");
}

export async function takeRequest(request: Request): Promise<LimitResult> {
  const active = getLimiters();
  // Fail closed: without a shared store there is no cap, so the model is not called.
  if (!active) return { ok: false, status: 503, message: "Asking is not set up on this server yet." };

  const subject = subjectFor(request);
  const burst = await active.burst.limit(subject);
  if (!burst.success) {
    return { ok: false, status: 429, message: "Too many questions in a minute. Wait a moment and ask again." };
  }
  const daily = await active.daily.limit(subject);
  if (!daily.success) {
    return {
      ok: false,
      status: 429,
      message: `Daily limit reached: ${active.dailyLimit} model requests a day, and a repair counts as one. It resets within 24 hours.`,
    };
  }
  return { ok: true, remaining: daily.remaining };
}
