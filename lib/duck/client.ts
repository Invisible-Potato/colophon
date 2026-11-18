import { guard } from "../agent/guard";
import type { ResultTable } from "../types";

// CLAUDE.md §6, layer 4.
export const RESULT_ROW_LIMIT = 50_000;
export const QUERY_TIMEOUT_MS = 10_000;

export type DuckEngine = {
  query: (sql: string) => Promise<ResultTable>;
  cancelPendingQuery: () => Promise<boolean>;
  /** Stops and rebuilds the worker when a query cannot be cancelled. */
  restart: () => Promise<void>;
};

export type GuardedResult =
  | { status: "ok"; result: ResultTable }
  | { status: "refused"; reason: string; sql: string }
  | { status: "failed"; error: string; sql: string }
  | { status: "too-large"; sql: string }
  | { status: "timed-out"; sql: string };

const TIMED_OUT = Symbol("timed out");

/** Must finish before any query. The order matters: see CLAUDE.md §6, layer 3. */
export async function hardenEngine(engine: Pick<DuckEngine, "query">) {
  await engine.query("LOAD json");
  await engine.query("SET enable_external_access = false");
}

function limited(sql: string) {
  const body = sql.trimEnd().replace(/;$/, "");
  // The line breaks stop a trailing comment from swallowing the closing bracket.
  return `SELECT * FROM (\n${body}\n) LIMIT ${RESULT_ROW_LIMIT + 1}`;
}

/** The only way to run SQL. Nothing outside this file reaches the engine's query method. */
export function createSqlClient(engine: DuckEngine, getTables: () => readonly string[]) {
  const options = () => ({
    tables: getTables(),
    readText: async (sql: string) => String((await engine.query(sql)).rows[0]?.[0] ?? ""),
  });

  async function runGuarded(sql: string): Promise<GuardedResult> {
    const verdict = await guard(sql, options());
    if (!verdict.ok) return { status: "refused", reason: verdict.reason, sql };

    // The text actually executed is checked too, so wrapping cannot change its meaning.
    const executable = limited(sql);
    const wrappedVerdict = await guard(executable, options());
    if (!wrappedVerdict.ok) return { status: "refused", reason: wrappedVerdict.reason, sql };

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<typeof TIMED_OUT>((resolve) => {
      timer = setTimeout(() => resolve(TIMED_OUT), QUERY_TIMEOUT_MS);
    });

    try {
      const outcome = await Promise.race([engine.query(executable), timeout]);
      if (outcome === TIMED_OUT) {
        const cancelled = await engine.cancelPendingQuery().catch(() => false);
        if (!cancelled) await engine.restart();
        return { status: "timed-out", sql };
      }
      if (outcome.rows.length > RESULT_ROW_LIMIT) return { status: "too-large", sql };
      return { status: "ok", result: outcome };
    } catch (error) {
      return { status: "failed", error: error instanceof Error ? error.message : String(error), sql };
    } finally {
      clearTimeout(timer);
    }
  }

  return { runGuarded };
}
