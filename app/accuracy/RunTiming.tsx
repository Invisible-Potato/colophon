"use client";

import { useSyncExternalStore } from "react";
import { GlyphLine } from "@/components/Screen/parts";
import { isStale, lastScheduledRun, nextScheduledRun, utcDate, WEEKLY_RUNS } from "@/lib/results";

// The page is built once, so "now" is read in the browser. The server render shows neither line.
const subscribe = () => () => undefined;
const useNow = () => useSyncExternalStore(subscribe, () => Math.floor(Date.now() / 60_000), () => null);

export function NextRun() {
  const minute = useNow();
  if (!WEEKLY_RUNS) return <>by hand</>;
  if (minute === null) return <>Mondays 03:00 UTC</>;
  return <>{utcDate(nextScheduledRun(new Date(minute * 60_000)))}, 03:00 UTC</>;
}

/** Names the run that should have replaced this one, once it is overdue. */
export function StaleNotice({ runAt }: { runAt: string }) {
  const minute = useNow();
  if (!WEEKLY_RUNS || minute === null) return null;
  const now = new Date(minute * 60_000);
  if (!isStale(new Date(runAt), now)) return null;
  return (
    <GlyphLine status="warning" className="type-body-compact rounded-md border border-rule-strong bg-surface px-16 py-12">
      <strong className="font-semibold">A run is missing.</strong>{" "}
      <span className="text-ink-muted">
        The run due on {utcDate(lastScheduledRun(now))} has not been published, so these figures are from{" "}
        {utcDate(new Date(runAt))}. The next is due {utcDate(nextScheduledRun(now))}.
      </span>
    </GlyphLine>
  );
}
