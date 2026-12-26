import type { ResultTable } from "../types";

/** What a result column holds, read from its Arrow type name. */
export type ColumnKind = "number" | "date" | "text" | "other";

export function columnKind(type: string): ColumnKind {
  if (/^(Int|Uint|Float|Decimal)/i.test(type)) return "number";
  if (/^(Date|Timestamp)/i.test(type)) return "date";
  if (/^(Utf8|LargeUtf8|Dictionary)/i.test(type)) return "text";
  return "other";
}

export const kindsOf = (result: ResultTable) => result.columns.map(({ type }) => columnKind(type));

export function asNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}

const CALENDAR_RANGES = {
  year: [1500, 2200],
  quarter: [1, 4],
  month: [1, 12],
  week: [1, 53],
  day: [1, 31],
} as const;
export type CalendarPart = keyof typeof CALENDAR_RANGES;

/** Words that make a column a measurement even when it also names a calendar part, as in count_per_month. */
const MEASURING =
  /^(count|n|num|number|total|sum|avg|average|mean|median|per|change|diff|difference|growth|increase|pct|percent|rate|price|cost|amount|value)$/;

/**
 * Which calendar part a numeric column holds, such as year(date), or null when it measures something.
 * A year says which row this is. It is never the highest or lowest figure, and never "2,026".
 */
export function calendarPart(result: ResultTable, index: number): CalendarPart | null {
  const { name, type } = result.columns[index];
  if (columnKind(type) !== "number") return null;
  const words = name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/);
  if (words.some((word) => MEASURING.test(word))) return null;
  const parts = words.filter((word): word is CalendarPart => word in CALENDAR_RANGES);
  if (parts.length !== 1) return null;
  const [low, high] = CALENDAR_RANGES[parts[0]];
  const values = result.rows.map((row) => row[index]).filter((value) => value !== null && value !== undefined);
  const fits = values.every((value) => {
    const number = asNumber(value);
    return number !== null && Number.isInteger(number) && number >= low && number <= high;
  });
  return values.length > 0 && fits ? parts[0] : null;
}

/** A figure as a reader expects it: grouped thousands, and no more decimals than it needs. */
export function formatFigure(value: unknown): string {
  const number = asNumber(value);
  if (number === null) return value === null || value === undefined ? "empty" : String(value);
  if (Number.isInteger(number)) return number.toLocaleString("en-US");
  const digits = Math.abs(number) >= 1 ? 2 : 3;
  return number.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export const showValue = (value: unknown) =>
  value === null || value === undefined || value === "" ? "(empty)" : String(value);
