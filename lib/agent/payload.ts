import type { AskRequest, JoinKey } from "./schema";

export type SchemaSource = { name: string; type: string };
export type Semantics = Record<string, string>;
export type TableSource = { name: string; columns: readonly SchemaSource[] };

/** Everything a request may describe. Names, types, a key and meanings: never a row value. */
export type PayloadContext = {
  tables: readonly TableSource[];
  join: JoinKey | null;
  semantics: Semantics;
};

/** A type string can carry values, as in ENUM('KG', 'kg'), so only its name is sent. */
export function payloadType(type: string) {
  if (/^ENUM\s*\(/i.test(type)) return "ENUM";
  return type.replace(/'(?:[^']|'')*'/g, "'…'");
}

/**
 * Takes only names and types. `ColumnMeta` also carries sample values for the profile, and
 * this function must never read them: the type of `columns` is narrowed to stop that.
 */
const describeTables = (tables: readonly TableSource[]) =>
  tables.map(({ name, columns }) => ({
    table: name,
    schema: columns.map((column) => ({ column: column.name, type: payloadType(column.type) })),
  }));

function common(question: string, context: PayloadContext) {
  return {
    question: question.trim(),
    tables: describeTables(context.tables),
    join: context.join,
    semantics: context.semantics,
    rows_included: 0 as const,
  };
}

/** Serialised once. This exact string is sent, stored and shown in the Sent tab. */
const serialise = (body: AskRequest) => JSON.stringify(body, null, 2);

export function buildPlanPayload(question: string, context: PayloadContext) {
  return serialise({ purpose: "plan", ...common(question, context) });
}

export function buildRepairPayload(
  question: string,
  context: PayloadContext,
  failure: { sql: string; error: string; attempt: number },
) {
  const names = context.tables.flatMap(({ name, columns }) => [name, ...columns.map((column) => column.name)]);
  return serialise({
    purpose: "repair",
    ...common(question, context),
    attempt: failure.attempt,
    failed_sql: failure.sql,
    engine_error: redactEngineError(failure.error, failure.sql, names),
  });
}

/** Asks for a suggested meaning per column, from names and types alone. */
export function buildMeaningsPayload(table: TableSource) {
  return serialise({ purpose: "meanings", tables: describeTables([table]), rows_included: 0 });
}

/**
 * Engine errors can quote the data, as in: Could not convert string 'Manila' to INT32.
 * Anything quoted, and any number, that the failed SQL does not already contain is replaced.
 */
export function redactEngineError(message: string, sql: string, names: readonly string[]) {
  const known = new Set(names.map((name) => name.toLowerCase()));
  const keep = (value: string) => value === "" || sql.includes(value) || known.has(value.toLowerCase());
  const redacted = message
    .replace(/'((?:[^']|'')*)'|"((?:[^"]|"")*)"/g, (match, single?: string, double?: string) =>
      keep(single ?? double ?? "") ? match : `${match[0]}…${match[0]}`,
    )
    .replace(/(?<![A-Za-z_\d.])(?<!LINE )-?\d+(?:\.\d+)?(?![A-Za-z_\d])/g, (number) =>
      sql.includes(number) ? number : "…",
    );
  return redacted.length > 1_000 ? `${redacted.slice(0, 1_000)}…` : redacted;
}

export const byteLength = (text: string) => new TextEncoder().encode(text).byteLength;

/**
 * Values from a result that appear in a sent body, outside the question the user typed and
 * the names it describes. Should never find anything; if it does, the Sent tab shows it as a
 * bug (BUILD.md §11).
 */
export function valuesInBody(body: string, values: Iterable<unknown>) {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(body) as Record<string, unknown>;
  } catch {
    return [];
  }
  const tables = Array.isArray(parsed.tables) ? (parsed.tables as { table?: unknown; schema?: unknown }[]) : [];
  const names = new Set(
    tables.flatMap(({ table, schema }) => [
      String(table ?? ""),
      ...(Array.isArray(schema) ? schema.map((column) => String((column as { column?: unknown }).column ?? "")) : []),
    ]),
  );
  // The question is the user's own words, so a value they typed is not a leak.
  const rest = Object.fromEntries(
    Object.entries(parsed).filter(([key]) => !["question", "tables", "join", "semantics"].includes(key)),
  );
  const text = JSON.stringify(rest);
  const found = new Set<string>();
  for (const value of values) {
    if (typeof value !== "string") continue;
    const candidate = value.trim();
    if (candidate.length >= 3 && !names.has(candidate) && text.includes(candidate)) found.add(candidate);
  }
  return [...found];
}
