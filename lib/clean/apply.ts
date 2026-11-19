import { rawTableName } from "../duck/load";
import { quoteIdentifier, quoteStringLiteral } from "../duck/sql-quote";
import type { Fix } from "../types";

export type SourceColumn = { name: string; type: string };

export const DATE_FORMATS = [
  "%Y-%m-%d",
  "%Y/%m/%d",
  "%d/%m/%Y",
  "%m/%d/%Y",
  "%d-%m-%Y",
  "%m-%d-%Y",
  "%d.%m.%Y",
] as const;

export const TEXT_SENTINELS = ["NA", "N/A", "-", "--", "NULL", "NONE"] as const;
export const NUMBER_SENTINELS = [-999, -9999] as const;
export const TOTAL_LABELS = ["TOTAL", "GRAND TOTAL", "SUBTOTAL", "SUM", "ALL"] as const;

const PLAIN_NUMBER = String.raw`^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]+)?$`;
const GROUPED_NUMBER = String.raw`^[+-]?[0-9]{1,3}(,[0-9]{3})+(\.[0-9]+)?$`;
export const DATE_SHAPE = String.raw`^([0-9]{4}[-/.][0-9]{1,2}[-/.][0-9]{1,2}|[0-9]{1,2}[-/.][0-9]{1,2}[-/.][0-9]{4})$`;

const STEP_ORDER: readonly Fix["defect"][] = [
  "trailing-space",
  "null-sentinel",
  "case-variants",
  "numeric-as-text",
  "date-format",
];

const textList = (values: readonly string[]) => values.map(quoteStringLiteral).join(", ");

export const isTextType = (type: string) => type.toUpperCase() === "VARCHAR";
export const isNumericType = (type: string) =>
  /^(U?TINYINT|U?SMALLINT|U?INTEGER|U?BIGINT|U?HUGEINT|FLOAT|DOUBLE|DECIMAL)/i.test(type);
export const canHoldNegative = (type: string) => isNumericType(type) && !/^U/i.test(type);

export const isTextSentinel = (value: string) =>
  `upper(trim(${value})) IN (${textList(TEXT_SENTINELS)})`;

/** Reads only plain numbers and 1,234.5 grouping, so "1,5" is never misread as 15. */
export function textToNumber(value: string) {
  const text = `trim(${value})`;
  return (
    `CASE WHEN regexp_matches(${text}, ${quoteStringLiteral(PLAIN_NUMBER)}) THEN try_cast(${text} AS DOUBLE) ` +
    `WHEN regexp_matches(${text}, ${quoteStringLiteral(GROUPED_NUMBER)}) ` +
    `THEN try_cast(replace(${text}, ',', '') AS DOUBLE) END`
  );
}

export function textToDate(value: string, formats: readonly string[]) {
  const text = `trim(${value})`;
  return (
    `CASE WHEN regexp_matches(${text}, ${quoteStringLiteral(DATE_SHAPE)}) ` +
    `THEN CAST(try_strptime(${text}, [${textList(formats)}]) AS DATE) END`
  );
}

export function totalRowCondition(keyColumns: readonly string[], reference = quoteIdentifier) {
  return keyColumns
    .map((name) => {
      const column = reference(name);
      return `(${column} IS NULL OR upper(trim(CAST(${column} AS VARCHAR))) IN (${textList(TOTAL_LABELS)}))`;
    })
    .join(" AND ");
}

function invalid(fix: Fix): never {
  throw new Error(`The fix for ${fix.column} does not match this table.`);
}

function columnStep(fix: Fix, type: string, value: string) {
  const text = isTextType(type);
  switch (fix.defect) {
    case "trailing-space":
      return text ? `trim(${value})` : invalid(fix);
    case "case-variants":
      return text ? `upper(trim(${value}))` : invalid(fix);
    case "numeric-as-text":
      return text ? textToNumber(value) : invalid(fix);
    case "null-sentinel":
      if (text) return `CASE WHEN ${isTextSentinel(value)} THEN NULL ELSE ${value} END`;
      if (!canHoldNegative(type)) invalid(fix);
      return `CASE WHEN ${value} IN (${NUMBER_SENTINELS.join(", ")}) THEN NULL ELSE ${value} END`;
    case "date-format": {
      const formats = fix.params?.formats ?? [];
      const known = formats.every((format) => (DATE_FORMATS as readonly string[]).includes(format));
      return text && formats.length > 0 && known ? textToDate(value, formats) : invalid(fix);
    }
    default:
      return invalid(fix);
  }
}

function keepRow(fix: Fix, columns: readonly SourceColumn[], reference: (name: string) => string) {
  const keys = fix.params?.keyColumns ?? [];
  const known = keys.every((key) => columns.some((column) => column.name === key));
  if (fix.column !== "*" || keys.length === 0 || !known) invalid(fix);
  return `NOT (${totalRowCondition(keys, reference)})`;
}

/** The expression for one fix alone. Stored on the fix as a record of what it does. */
export function fixExpression(fix: Fix, columns: readonly SourceColumn[]) {
  if (fix.defect === "totals-row") return keepRow(fix, columns, quoteIdentifier);
  const column = columns.find(({ name }) => name === fix.column) ?? invalid(fix);
  return columnStep(fix, column.type, quoteIdentifier(column.name));
}

/**
 * The one statement outside the guard. It takes structured fixes and reads neither `fix.sql`
 * nor any other free text as SQL, so a tampered recipe cannot add to the statement.
 */
export function buildCleanViewSql(
  table: string,
  columns: readonly SourceColumn[],
  fixes: readonly Fix[],
) {
  const applied = fixes.filter((fix) => fix.state === "applied");
  const reference = (name: string) => `src.${quoteIdentifier(name)}`;
  for (const fix of applied) {
    if (fix.defect !== "totals-row" && !columns.some(({ name }) => name === fix.column)) invalid(fix);
  }

  const selected = columns.map(({ name, type }) => {
    let value = reference(name);
    for (const defect of STEP_ORDER) {
      const fix = applied.find((item) => item.column === name && item.defect === defect);
      if (fix) value = columnStep(fix, type, value);
    }
    return `${value} AS ${quoteIdentifier(name)}`;
  });

  const conditions = applied
    .filter((fix) => fix.defect === "totals-row")
    .map((fix) => keepRow(fix, columns, reference));
  const where = conditions.length > 0 ? ` WHERE ${conditions.join(" AND ")}` : "";

  return (
    `CREATE OR REPLACE VIEW ${quoteIdentifier(table)} AS SELECT ${selected.join(", ")} ` +
    `FROM ${quoteIdentifier(rawTableName(table))} AS src${where}`
  );
}
