import { isDateType, isNumberType } from "./columns";
import { quoteIdentifier, quoteStringLiteral } from "./duck/sql-quote";
import type { ResultTable } from "./types";

/**
 * A pivot is built here, as structured choices, and only then turned into SQL. Every name is
 * checked against the table's columns and every function comes from a fixed list, so no text
 * the user typed becomes SQL. The statements still run through the guard (rule 2).
 */
export type Aggregate = "sum" | "avg" | "count";
export type DateBucket = "year" | "quarter" | "month";
export type PivotAxis = { column: string; bucket: DateBucket | null };

export type PivotSpec = {
  table: string;
  rows: PivotAxis;
  columns: PivotAxis | null;
  /** The number combined in each cell. Null when counting rows. */
  value: string | null;
  aggregate: Aggregate;
  filter: { column: string; value: string | null } | null;
};

export const MAX_ROWS = 20;
export const MAX_COLUMNS = 12;
export const DRILL_LIMIT = 50;

type Column = { name: string; type: string };

const AGGREGATE_SQL: Record<Aggregate, (value: string) => string> = {
  sum: (value) => `sum(${value})`,
  avg: (value) => `avg(${value})`,
  count: () => "count(*)",
};

function invalid(): never {
  throw new Error("That pivot does not match this table.");
}

function column(columns: readonly Column[], name: string) {
  return columns.find((item) => item.name === name) ?? invalid();
}

/** The key an axis groups by, always as text so every cell key compares the same way. */
export function axisExpression(axis: PivotAxis, columns: readonly Column[]) {
  const found = column(columns, axis.column);
  const name = quoteIdentifier(found.name);
  if (!axis.bucket) return `CAST(${name} AS VARCHAR)`;
  if (!isDateType(found.type)) invalid();
  switch (axis.bucket) {
    case "year":
      return `CAST(year(${name}) AS VARCHAR)`;
    case "quarter":
      return `CAST(year(${name}) AS VARCHAR) || ' Q' || CAST(quarter(${name}) AS VARCHAR)`;
    case "month":
      return `strftime(${name}, '%Y-%m')`;
    default:
      return invalid();
  }
}

function valueExpression(spec: PivotSpec, columns: readonly Column[]) {
  if (spec.aggregate === "count") return AGGREGATE_SQL.count("");
  if (!spec.value) invalid();
  const found = column(columns, spec.value);
  if (!isNumberType(found.type)) invalid();
  return AGGREGATE_SQL[spec.aggregate](quoteIdentifier(found.name));
}

function whereClause(spec: PivotSpec, columns: readonly Column[], extra: string[] = []) {
  const conditions = [...extra];
  if (spec.filter) {
    const found = column(columns, spec.filter.column);
    const value = spec.filter.value === null ? "NULL" : quoteStringLiteral(spec.filter.value);
    conditions.push(`CAST(${quoteIdentifier(found.name)} AS VARCHAR) IS NOT DISTINCT FROM ${value}`);
  }
  return conditions.length > 0 ? ` WHERE ${conditions.join(" AND ")}` : "";
}

/**
 * One statement for the whole grid: every cell, every row and column total, and the grand
 * total, each combined from the rows themselves, so a total of averages is a true average.
 */
export function pivotSql(spec: PivotSpec, columns: readonly Column[]) {
  const r = axisExpression(spec.rows, columns);
  const c = spec.columns ? axisExpression(spec.columns, columns) : null;
  const value = valueExpression(spec, columns);
  const sets = c ? "GROUPING SETS ((r, c), (r), (c), ())" : "GROUPING SETS ((r), ())";
  // A sum of decimals or big integers comes back as a 38-digit number Arrow cannot hand over
  // as a plain number, so every value is read as a double.
  return `SELECT ${r} AS r, ${c ?? "CAST(NULL AS VARCHAR)"} AS c, grouping(r) AS gr, ${c ? "grouping(c)" : "1"} AS gc,
  CAST(${value} AS DOUBLE) AS v, count(*) AS n
FROM ${quoteIdentifier(spec.table)}${whereClause(spec, columns)}
GROUP BY ${sets}`;
}

export type CellKey = { row: string | null; column: string | null };
export type PivotCell = { value: number | null; rows: number };

export type PivotView = {
  rowKeys: (string | null)[];
  columnKeys: (string | null)[];
  hiddenRows: number;
  hiddenColumns: number;
  cells: Map<string, PivotCell>;
  rowTotals: Map<string, PivotCell>;
  columnTotals: Map<string, PivotCell>;
  grand: PivotCell;
};

export const keyOf = (value: string | null) => (value === null ? "\u0000null" : value);

const number = (value: unknown) => (value === null || value === undefined ? null : Number(value));

/** Turns the long result into a grid. Rows are the most frequent first; date columns stay in order. */
export function readPivot(result: ResultTable, spec: PivotSpec, columnTypes: readonly Column[]): PivotView {
  const at = (name: string) => result.columns.findIndex((item) => item.name === name);
  const [ri, ci, gri, gci, vi, ni] = ["r", "c", "gr", "gc", "v", "n"].map(at);
  const cells = new Map<string, PivotCell>();
  const rowTotals = new Map<string, PivotCell>();
  const columnTotals = new Map<string, PivotCell>();
  let grand: PivotCell = { value: null, rows: 0 };

  for (const row of result.rows) {
    const r = row[ri] as string | null;
    const c = row[ci] as string | null;
    const cell = { value: number(row[vi]), rows: Number(row[ni] ?? 0) };
    const rowGrouped = Number(row[gri]) === 0;
    const columnGrouped = Number(row[gci]) === 0;
    if (rowGrouped && columnGrouped) cells.set(`${keyOf(r)}|${keyOf(c)}`, cell);
    else if (rowGrouped) rowTotals.set(keyOf(r), cell);
    else if (columnGrouped) columnTotals.set(keyOf(c), cell);
    else grand = cell;
  }

  const rowCount = (key: string | null) => rowTotals.get(keyOf(key))?.rows ?? 0;
  const allRows = [...new Set(result.rows.filter((row) => Number(row[gri]) === 0).map((row) => row[ri] as string | null))];
  const rowKeys = allRows.sort((a, b) => rowCount(b) - rowCount(a) || String(a).localeCompare(String(b))).slice(0, MAX_ROWS);

  let columnKeys: (string | null)[] = [];
  if (spec.columns) {
    const allColumns = [...new Set(result.rows.filter((row) => Number(row[gci]) === 0).map((row) => row[ci] as string | null))];
    const dated = spec.columns.bucket !== null || isDateType(columnTypes.find(({ name }) => name === spec.columns?.column)?.type ?? "");
    const count = (key: string | null) => columnTotals.get(keyOf(key))?.rows ?? 0;
    const ordered = dated
      ? allColumns.sort((a, b) => String(a).localeCompare(String(b)))
      : allColumns.sort((a, b) => count(b) - count(a) || String(a).localeCompare(String(b)));
    // Dates keep their latest periods; other columns keep their most frequent values.
    columnKeys = dated ? ordered.slice(-MAX_COLUMNS) : ordered.slice(0, MAX_COLUMNS);
    return {
      rowKeys,
      columnKeys,
      hiddenRows: allRows.length - rowKeys.length,
      hiddenColumns: allColumns.length - columnKeys.length,
      cells,
      rowTotals,
      columnTotals,
      grand,
    };
  }
  return { rowKeys, columnKeys, hiddenRows: allRows.length - rowKeys.length, hiddenColumns: 0, cells, rowTotals, columnTotals, grand };
}

/** The rows behind one cell, a row or column total, or the whole grid. */
export function drillSql(spec: PivotSpec, columns: readonly Column[], key: CellKey) {
  const conditions: string[] = [];
  const equal = (expression: string, value: string | null) =>
    `${expression} IS NOT DISTINCT FROM ${value === null ? "NULL" : quoteStringLiteral(value)}`;
  if (key.row !== undefined && key.row !== ALL) conditions.push(equal(axisExpression(spec.rows, columns), key.row));
  if (spec.columns && key.column !== ALL) conditions.push(equal(axisExpression(spec.columns, columns), key.column));
  const where = whereClause(spec, columns, conditions);
  return {
    rows: `SELECT * FROM ${quoteIdentifier(spec.table)}${where} LIMIT ${DRILL_LIMIT}`,
    all: `SELECT * FROM ${quoteIdentifier(spec.table)}${where}`,
    count: `SELECT count(*) AS n FROM ${quoteIdentifier(spec.table)}${where}`,
  };
}

export const aggregateWord: Record<Aggregate, string> = { sum: "Sum", avg: "Average", count: "Count" };

/** The row totals as a bar chart, for pinning a pivot to the Dashboard. */
export function pivotChartSql(spec: PivotSpec, columns: readonly Column[]) {
  const rowLabel = spec.rows.bucket ? `${spec.rows.column} (${spec.rows.bucket})` : spec.rows.column;
  const valueLabel = spec.aggregate === "count" ? "rows" : `${aggregateWord[spec.aggregate].toLowerCase()} ${spec.value}`;
  const sql = `SELECT ${axisExpression(spec.rows, columns)} AS ${quoteIdentifier(rowLabel)}, CAST(${valueExpression(spec, columns)} AS DOUBLE) AS ${quoteIdentifier(valueLabel)}
FROM ${quoteIdentifier(spec.table)}${whereClause(spec, columns)} GROUP BY 1 ORDER BY 2 DESC LIMIT 30`;
  return { sql, chart: { mark: "bar" as const, x: rowLabel, y: valueLabel, rationale: "row totals from a pivot" } };
}

/** Marks a total in a cell key: every row, or every column. */
export const ALL = "\u0000all";

export function filterValuesSql(table: string, columns: readonly Column[], name: string) {
  const found = column(columns, name);
  const value = `CAST(${quoteIdentifier(found.name)} AS VARCHAR)`;
  return `SELECT ${value} AS value, count(*) AS n FROM ${quoteIdentifier(table)} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 50`;
}

const csvField = (value: string) => (/[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

/** The grid as shown, with its totals, for the user to save. */
export function pivotCsv(view: PivotView, spec: PivotSpec, format: (value: number | null) => string) {
  const label = (value: string | null) => (value === null ? "(empty)" : value);
  const header = [spec.rows.column, ...view.columnKeys.map(label), spec.columns ? "All" : spec.aggregate];
  const lines = view.rowKeys.map((row) => [
    label(row),
    ...view.columnKeys.map((columnKey) => format(view.cells.get(`${keyOf(row)}|${keyOf(columnKey)}`)?.value ?? null)),
    format(view.rowTotals.get(keyOf(row))?.value ?? null),
  ]);
  const totals = ["All", ...view.columnKeys.map((columnKey) => format(view.columnTotals.get(keyOf(columnKey))?.value ?? null)), format(view.grand.value)];
  return [header, ...lines, totals].map((line) => line.map(csvField).join(",")).join("\n");
}
