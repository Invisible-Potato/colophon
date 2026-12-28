import { z } from "../zod";
import { MEANINGS, openStore } from "../store";
import type { SentRecord } from "../types";
import { buildMeaningsPayload, byteLength, type Semantics, type TableSource } from "./payload";
import type { MeaningsResponse } from "./schema";

export type ColumnMeaning = { meaning: string; state: "suggested" | "confirmed" };

export type Meanings = {
  columns: Record<string, ColumnMeaning>;
  status: "none" | "asking" | "ready" | "error";
  error: string | null;
  /** The request that asked for the suggestions, as the exact text sent. */
  sent: SentRecord | null;
  remembered: boolean;
};

export const NO_MEANINGS: Meanings = { columns: {}, status: "none", error: null, sent: null, remembered: true };

const stored = z.object({
  datasetHash: z.string().regex(/^[0-9a-f]{16}$/),
  columns: z.record(
    z.string(),
    z.object({ meaning: z.string().max(500), state: z.enum(["suggested", "confirmed"]) }),
  ),
  at: z.string(),
});

export async function loadMeanings(datasetHash: string): Promise<Record<string, ColumnMeaning> | null> {
  try {
    const parsed = stored.safeParse(await (await openStore()).get(MEANINGS, datasetHash));
    return parsed.success ? parsed.data.columns : null;
  } catch {
    return null;
  }
}

/** Returns whether the meanings were kept. */
export async function saveMeanings(datasetHash: string, columns: Record<string, ColumnMeaning>) {
  try {
    await (await openStore()).put(MEANINGS, { datasetHash, columns, at: new Date().toISOString() });
    return true;
  } catch {
    return false;
  }
}

/** Only meanings the user confirmed are sent with a question. */
export function confirmedSemantics(meanings: Meanings, columns: readonly string[]): Semantics {
  return Object.fromEntries(
    columns.flatMap((column) => {
      const entry = meanings.columns[column];
      return entry?.state === "confirmed" && entry.meaning.trim() ? [[column, entry.meaning.trim()]] : [];
    }),
  );
}

/** Columns with a suggestion still waiting. With no suggestions at all, nothing is flagged. */
export function unconfirmedColumns(meanings: Meanings, columns: readonly string[]) {
  if (Object.keys(meanings.columns).length === 0) return [];
  return columns.filter((column) => meanings.columns[column]?.state !== "confirmed");
}

/** Merges a model reply into the meanings already held, never overwriting a confirmed one. */
export function mergeSuggestions(
  current: Record<string, ColumnMeaning>,
  suggestions: readonly { column: string; meaning: string }[],
  columns: readonly string[],
) {
  const known = new Set(columns);
  const next = { ...current };
  for (const { column, meaning } of suggestions) {
    if (!known.has(column) || next[column]?.state === "confirmed") continue;
    next[column] = { meaning: meaning.trim().slice(0, 300), state: "suggested" };
  }
  return next;
}

export type MeaningsRequest = { body: string; record: SentRecord };

export function meaningsRequest(table: TableSource): MeaningsRequest {
  const body = buildMeaningsPayload(table);
  return { body, record: { purpose: "meanings", body, bytes: byteLength(body), at: new Date().toISOString() } };
}

/** The browser path for suggestions: our route, our key, the same rate limit as questions. */
export async function postMeanings(body: string): Promise<MeaningsResponse> {
  try {
    const response = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(150_000),
    });
    try {
      return (await response.json()) as MeaningsResponse;
    } catch {
      return { ok: false, error: `The server answered with HTTP ${response.status}.` };
    }
  } catch {
    return { ok: false, error: "The request could not reach the server." };
  }
}
