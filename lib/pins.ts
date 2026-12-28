import { z } from "./zod";
import { openStore, PINS } from "./store";

/**
 * A pinned chart keeps its question, its SQL and its chart choice, never its rows: it re-runs on
 * the loaded data, through the guard, each time the Dashboard opens. Pins belong to a file's bytes.
 */
const Pin = z.object({
  id: z.string().min(1).max(100),
  question: z.string().max(500),
  sql: z.string().min(1).max(20_000),
  chart: z.object({
    mark: z.enum(["bar", "line", "point"]),
    x: z.string().max(256),
    y: z.string().max(256),
    rationale: z.string().max(500),
  }),
  source: z.enum(["analyst", "pivot"]),
  at: z.string(),
});
export type Pin = z.infer<typeof Pin>;

const Stored = z.object({ datasetHash: z.string().regex(/^[0-9a-f]{16}$/), pins: z.array(Pin).max(50) });

export async function loadPins(datasetHash: string): Promise<Pin[]> {
  try {
    const parsed = Stored.safeParse(await (await openStore()).get(PINS, datasetHash));
    return parsed.success ? parsed.data.pins : [];
  } catch {
    return [];
  }
}

async function savePins(datasetHash: string, pins: Pin[]) {
  try {
    await (await openStore()).put(PINS, { datasetHash, pins });
    return true;
  } catch {
    return false;
  }
}

/** Adds a pin, or replaces one with the same SQL. Returns whether it was kept. */
export async function addPin(datasetHash: string, pin: Omit<Pin, "id" | "at">) {
  const pins = (await loadPins(datasetHash)).filter((existing) => existing.sql !== pin.sql);
  return savePins(datasetHash, [{ ...pin, id: crypto.randomUUID(), at: new Date().toISOString() }, ...pins].slice(0, 50));
}

export async function removePin(datasetHash: string, id: string) {
  return savePins(
    datasetHash,
    (await loadPins(datasetHash)).filter((pin) => pin.id !== id),
  );
}
