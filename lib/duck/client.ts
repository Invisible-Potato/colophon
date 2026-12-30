import { guard, parseAccepted } from "../agent/guard";
import type { ResultTable } from "../types";
import { quoteIdentifier, quoteStringLiteral } from "./sql-quote";

// CLAUDE.md §6, layer 4.
export const RESULT_ROW_LIMIT = 50_000;
export const QUERY_TIMEOUT_MS = 10_000;
/** A single-threaded worker cannot answer a cancel while it is busy, so don't wait long. */
export const CANCEL_GRACE_MS = 1_000;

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

type HardenOptions = {
  /** Same-origin address of the vendored extensions. */
  extensionRepository?: string;
  /** Extensions to load before the engine is locked. */
  extensions?: readonly string[];
  /** The one directory registered browser files may be read from. */
  allowedDirectory?: string;
};

/** Must finish before any query. The order matters: see CLAUDE.md §6, layer 3. */
export async function hardenEngine(
  engine: Pick<DuckEngine, "query">,
  { extensionRepository, extensions = ["json"], allowedDirectory }: HardenOptions = {},
) {
  if (extensionRepository) {
    await engine.query(`SET custom_extension_repository = ${quoteStringLiteral(extensionRepository)}`);
  }
  for (const extension of extensions) {
    await engine.query(`LOAD ${quoteIdentifier(extension)}`);
  }
  if (allowedDirectory) {
    await engine.query(`SET allowed_directories = [${quoteStringLiteral(allowedDirectory)}]`);
  }
  await engine.query("SET enable_external_access = false");
}

async function cancelInTime(engine: Pick<DuckEngine, "cancelPendingQuery">) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const grace = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), CANCEL_GRACE_MS);
  });
  try {
    return await Promise.race([engine.cancelPendingQuery().catch(() => false), grace]);
  } finally {
    clearTimeout(timer);
  }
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
        if (!(await cancelInTime(engine))) await engine.restart();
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

  /** Reads a statement without running it. It gives nothing for one the guard refuses. */
  const parse = (sql: string) => parseAccepted(sql, options());

  return { runGuarded, parse };
}
