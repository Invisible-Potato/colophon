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

type Counted = Awaited<ReturnType<Ratelimit["limit"]>>;
type Limiters = { daily: Ratelimit; burst: Ratelimit; dailyLimit: number };
let limiters: Limiters | null | undefined;

/** The shared store, or null when this server has no address and token for it. */
export function openStore(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? new Redis({ url, token }) : null;
}

function getLimiters(): Limiters | null {
  if (limiters !== undefined) return limiters;
  const redis = openStore();
  if (!redis || !process.env.DAILY_SALT) {
    limiters = null;
    return limiters;
  }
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

/**
 * The store cannot be reached, so nothing is counted and the model is not called. The library lets a request
 * through when the store times out, which would leave no cap at all, so a timeout is refused here too.
 */
const UNREACHABLE: LimitResult = {
  ok: false,
  status: 503,
  message: "The question counter cannot be reached, so the model was not called. Nothing is wrong with your question.",
};

export async function takeRequest(request: Request): Promise<LimitResult> {
  const active = getLimiters();
  // Fail closed: without a shared store there is no cap, so the model is not called.
  if (!active) return { ok: false, status: 503, message: "Asking is not set up on this server yet." };

  const subject = subjectFor(request);
  let burst: Counted;
  let daily: Counted;
  try {
    burst = await active.burst.limit(subject);
    if (burst.reason === "timeout") return UNREACHABLE;
    if (!burst.success) {
      return { ok: false, status: 429, message: "Too many questions in a minute. Wait a moment and ask again." };
    }
    daily = await active.daily.limit(subject);
    if (daily.reason === "timeout") return UNREACHABLE;
  } catch (error) {
    // Log what went wrong, never the store's address or token.
    console.error(`ask: the rate-limit store failed (${error instanceof Error ? error.name : "unknown"})`);
    return UNREACHABLE;
  }
  if (!daily.success) {
    return {
      ok: false,
      status: 429,
      message: `Daily limit reached: ${active.dailyLimit} model requests a day, and a repair or a look for other names counts as one. It resets within 24 hours.`,
    };
  }
  return { ok: true, remaining: daily.remaining };
}
