import type { ColumnMeta } from "../types";
import type { DuckEngine, GuardedResult } from "./client";
import { LOCAL_FILE_DIRECTORY } from "./config";
import { quoteIdentifier, quoteStringLiteral } from "./sql-quote";

export type FileFormat = "parquet" | "csv" | "tsv" | "json";

const FORMAT_BY_EXTENSION: Record<string, FileFormat> = {
  parquet: "parquet",
  csv: "csv",
  tsv: "tsv",
  json: "json",
  jsonl: "json",
  ndjson: "json",
};

export const ACCEPTED_FILE_TYPES = Object.keys(FORMAT_BY_EXTENSION)
  .map((extension) => `.${extension}`)
  .join(",");

export function detectFormat(fileName: string): FileFormat | null {
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  return FORMAT_BY_EXTENSION[extension] ?? null;
}

/** A plain SQL name that people can type, derived from the file name. */
export function tableNameFromFile(fileName: string) {
  const stem = fileName.replace(/\.[^.]+$/, "").toLowerCase();
  const cleaned = stem.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (!cleaned) return "dataset";
  return /^[a-z]/.test(cleaned) ? cleaned : `t_${cleaned}`;
}

export function localFilePath(id: string, format: FileFormat) {
  return `${LOCAL_FILE_DIRECTORY}/${id}.${format}`;
}

function readerSql(path: string, format: FileFormat) {
  const file = quoteStringLiteral(path);
  if (format === "parquet") return `read_parquet(${file})`;
  if (format === "tsv") return `read_csv(${file}, delim = '\t')`;
  if (format === "json") return `read_json(${file})`;
  return `read_csv(${file})`;
}

export const rawTableName = (table: string) => `${table}_raw`;

/** The loader is trusted code, so its fixed statements do not pass through the guard. */
export async function createTables(
  engine: Pick<DuckEngine, "query">,
  table: string,
  path: string,
  format: FileFormat,
) {
  const raw = quoteIdentifier(rawTableName(table));
  // Parquet is read in place. Text formats are parsed once into a table.
  const kind = format === "parquet" ? "VIEW" : "TABLE";
  await engine.query(`CREATE OR REPLACE ${kind} ${raw} AS SELECT * FROM ${readerSql(path, format)}`);
  await engine.query(`CREATE OR REPLACE VIEW ${quoteIdentifier(table)} AS SELECT * FROM ${raw}`);
}

export async function dropTables(
  engine: Pick<DuckEngine, "query">,
  table: string,
  format: FileFormat,
) {
  const kind = format === "parquet" ? "VIEW" : "TABLE";
  await engine.query(`DROP VIEW IF EXISTS ${quoteIdentifier(table)}`);
  await engine.query(`DROP ${kind} IF EXISTS ${quoteIdentifier(rawTableName(table))}`);
}

export async function describeTable(engine: Pick<DuckEngine, "query">, table: string) {
  const { rows } = await engine.query(
    `SELECT column_name, column_type FROM (DESCRIBE ${quoteIdentifier(table)})`,
  );
  return rows.map(([name, type]) => ({ name: String(name), type: String(type) }));
}

export function profileSql(table: string, columns: readonly { name: string }[]) {
  const parts = columns.flatMap(({ name }, index) => {
    const column = quoteIdentifier(name);
    return [
      `count(${column}) AS c${index}_present`,
      `approx_count_distinct(${column}) AS c${index}_distinct`,
      `CAST(any_value(${column}) AS VARCHAR) AS c${index}_sample`,
    ];
  });
  return `SELECT ${["count(*) AS row_count", ...parts].join(", ")} FROM ${quoteIdentifier(table)}`;
}

export type DatasetProfile = { rows: number | null; columns: ColumnMeta[] };

export function readProfile(
  outcome: GuardedResult,
  columns: readonly { name: string; type: string }[],
): DatasetProfile {
  const blank = columns.map((column) => ({ ...column, missing: null, distinct: null, sample: null }));
  if (outcome.status !== "ok") return { rows: null, columns: blank };

  const row = outcome.result.rows[0] ?? [];
  const rows = Number(row[0] ?? 0);
  return {
    rows,
    columns: columns.map((column, index) => {
      const present = Number(row[1 + index * 3] ?? 0);
      const sample = row[3 + index * 3];
      return {
        ...column,
        missing: rows === 0 ? 0 : (rows - present) / rows,
        // The estimate can overshoot; a column cannot hold more values than it has cells.
        distinct: Math.min(Number(row[2 + index * 3] ?? 0), present),
        sample: sample === null || sample === undefined ? null : String(sample),
      };
    }),
  };
}
