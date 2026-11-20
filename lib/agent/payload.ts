import type { AskRequest } from "./schema";

export type SchemaSource = { name: string; type: string };
export type Semantics = Record<string, string>;

/** A type string can carry values, as in ENUM('KG', 'kg'), so only its name is sent. */
export function payloadType(type: string) {
  if (/^ENUM\s*\(/i.test(type)) return "ENUM";
  return type.replace(/'(?:[^']|'')*'/g, "'…'");
}

/**
 * Takes only names and types. `ColumnMeta` also carries sample values for the profile, and
 * this function must never read them: the type of `columns` is narrowed to stop that.
 */
function common(question: string, table: string, columns: readonly SchemaSource[], semantics: Semantics) {
  return {
    question: question.trim(),
    table,
    schema: columns.map(({ name, type }) => ({ column: name, type: payloadType(type) })),
    semantics,
    rows_included: 0 as const,
  };
}

/** Serialised once. This exact string is sent, stored and shown in the Sent tab. */
const serialise = (body: AskRequest) => JSON.stringify(body, null, 2);

export function buildPlanPayload(
  question: string,
  table: string,
  columns: readonly SchemaSource[],
  semantics: Semantics = {},
) {
  return serialise({ purpose: "plan", ...common(question, table, columns, semantics) });
}

export function buildRepairPayload(
  question: string,
  table: string,
  columns: readonly SchemaSource[],
  failure: { sql: string; error: string; attempt: number },
  semantics: Semantics = {},
) {
  const names = [table, ...columns.map(({ name }) => name)];
  return serialise({
    purpose: "repair",
    ...common(question, table, columns, semantics),
    attempt: failure.attempt,
    failed_sql: failure.sql,
    engine_error: redactEngineError(failure.error, failure.sql, names),
  });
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
