import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { openStore } from "./ratelimit";

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Vercel sends CRON_SECRET with its own daily call (vercel.json). Without one set, nobody is let in. */
export function isScheduledCall(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`));
}

/**
 * Upstash deletes a free database after 14 days without use, and then nobody can ask a question. One small write a
 * day prevents that. The key is always the same one, so nothing builds up.
 */
export async function touchStore(): Promise<boolean> {
  const store = openStore();
  if (!store) return false;
  try {
    await store.set("keep-alive", new Date().toISOString());
    return true;
  } catch (error) {
    // Log what went wrong, never the store's address or token.
    console.error(`keep-alive: the rate-limit store failed (${error instanceof Error ? error.name : "unknown"})`);
    return false;
  }
}
