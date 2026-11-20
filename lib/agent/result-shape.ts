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
