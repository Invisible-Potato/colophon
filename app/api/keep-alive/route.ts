import { isScheduledCall, touchStore } from "@/lib/server/keep-alive";

const reply = (ok: boolean, status: number) => Response.json({ ok }, { status, headers: { "Cache-Control": "no-store" } });

/** Called once a day by Vercel, so the free rate-limit store is never deleted for being idle. */
export async function GET(request: Request) {
  if (!isScheduledCall(request)) return reply(false, 401);
  return (await touchStore()) ? reply(true, 200) : reply(false, 503);
}
