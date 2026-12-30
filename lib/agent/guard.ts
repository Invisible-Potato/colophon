import { quoteStringLiteral } from "../duck/sql-quote";

export type GuardVerdict = { ok: true } | { ok: false; reason: string };

export type GuardOptions = {
  /** Names of the tables the user has loaded. Nothing else can be read. */
  tables: readonly string[];
  /** Runs a query and returns its single text value. */
  readText: (sql: string) => Promise<string>;
};

type AstNode = Record<string, unknown>;

const refuse = (reason: string): GuardVerdict => ({ ok: false, reason });
const isNode = (value: unknown): value is AstNode =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const QUERY_NODE_TYPES = new Set([
  "SELECT_NODE",
  "SET_OPERATION_NODE",
  "CTE_NODE",
  "RECURSIVE_CTE_NODE",
]);

const SAFE_TABLE_FUNCTIONS = new Set(["unnest", "range", "generate_series"]);

// Reaches files, the network, settings, the catalog, or runs SQL held in a string.
const DENIED_FUNCTION =
  /^(read_|scan_|parquet_|sniff_|glob$|copy_|httpfs|install|load|query$|query_table$|getenv$|getvariable$|current_setting$|duckdb_|pragma_|sqlite_|postgres_|mysql_|iceberg_|delta_|json_execute_|json_serialize_|json_deserialize_|from_substrait|get_substrait|sql_auto_complete$|which_secret$|add_parquet_key$|nextval$|currval$|checkpoint$|force_checkpoint$|enable_|disable_)/i;

function collectCteNames(value: unknown, names: Set<string>) {
  if (Array.isArray(value)) {
    value.forEach((item) => collectCteNames(item, names));
    return;
  }
  if (!isNode(value)) return;
  const cteMap = value.cte_map;
  if (isNode(cteMap) && Array.isArray(cteMap.map)) {
    for (const entry of cteMap.map) {
      if (isNode(entry) && typeof entry.key === "string") names.add(entry.key.toLowerCase());
    }
  }
  Object.values(value).forEach((item) => collectCteNames(item, names));
}

function findViolation(value: unknown, readable: ReadonlySet<string>): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const violation = findViolation(item, readable);
      if (violation) return violation;
    }
    return null;
  }
  if (!isNode(value)) return null;

  if (value.type === "SHOW_REF") return "Only a SELECT can run here, not DESCRIBE, SHOW or SUMMARIZE.";

  if (value.type === "BASE_TABLE") {
    const name = String(value.table_name ?? "");
    if (value.catalog_name || value.schema_name) {
      return `Only your loaded tables can be read, so "${name}" cannot name a schema or catalog.`;
    }
    if (!readable.has(name.toLowerCase())) return `"${name}" is not one of your loaded tables.`;
  }

  if (value.type === "TABLE_FUNCTION" && isNode(value.function)) {
    const name = String(value.function.function_name ?? "").toLowerCase();
    if (!SAFE_TABLE_FUNCTIONS.has(name)) return `The table function ${name} is not allowed.`;
  }

  if (typeof value.function_name === "string" && DENIED_FUNCTION.test(value.function_name)) {
    return `The function ${value.function_name.toLowerCase()} is not allowed.`;
  }

  for (const item of Object.values(value)) {
    const violation = findViolation(item, readable);
    if (violation) return violation;
  }
  return null;
}

/** Judges DuckDB's parse of a statement. Anything unexpected is refused. */
export function inspectSerializedSql(serialized: string, tables: readonly string[]): GuardVerdict {
  let ast: unknown;
  try {
    ast = JSON.parse(serialized);
  } catch {
    return refuse("The query could not be checked, so it was not run.");
  }
  if (!isNode(ast)) return refuse("The query could not be checked, so it was not run.");

  if (ast.error) {
    const message = String(ast.error_message ?? "The statement was rejected.");
    return refuse(
      ast.error_type === "not implemented" ? "Only one read-only SELECT can run here." : message,
    );
  }

  const statements = ast.statements;
  if (!Array.isArray(statements) || statements.length !== 1) {
    return refuse("Only one statement can run at a time.");
  }
  const statement = statements[0];
  if (!isNode(statement) || !isNode(statement.node) || !QUERY_NODE_TYPES.has(String(statement.node.type))) {
    return refuse("Only one read-only SELECT can run here.");
  }

  const readable = new Set(tables.map((table) => table.toLowerCase()));
  collectCteNames(statement, readable);
  const violation = findViolation(statement, readable);
  return violation ? refuse(violation) : { ok: true };
}

/** DuckDB's own parse of a statement, as text. The statement is not run. */
const serialize = (sql: string, readText: GuardOptions["readText"]) =>
  // json_serialize_sql rejects a bound parameter, so the text is passed as a quoted value.
  readText(`SELECT json_serialize_sql(${quoteStringLiteral(sql)})`);

/** The parse of a statement the guard accepts, for code that needs to know what it compares. Null otherwise. */
export async function parseAccepted(sql: string, { tables, readText }: GuardOptions): Promise<unknown> {
  if (sql.includes("\0")) return null;
  try {
    const serialized = await serialize(sql, readText);
    return inspectSerializedSql(serialized, tables).ok ? JSON.parse(serialized) : null;
  } catch {
    return null;
  }
}

/** Parses SQL with DuckDB itself, without running it, then inspects the result. */
export async function guard(sql: string, { tables, readText }: GuardOptions): Promise<GuardVerdict> {
  if (sql.includes("\0")) return refuse("The query contains a character that cannot be run.");
  try {
    const serialized = await serialize(sql, readText);
    return inspectSerializedSql(serialized, tables);
  } catch {
    return refuse("The query could not be checked, so it was not run.");
  }
}
