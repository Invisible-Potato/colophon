import { formatCount } from "../format";
import type { ResultTable } from "../types";
import { asNumber, formatFigure, kindsOf, showValue } from "./result-shape";

/** A figure points at the row it came from, so a click can show that row. */
export type AnswerPart = string | { figure: string; row: number };

export type WrittenAnswer = {
  parts: AnswerPart[];
  /** The same sentence as plain text, for the record. */
  text: string;
  detail: string;
};

const DETAIL = "Written in this tab from the result. Nothing was sent to write it.";

function finish(parts: AnswerPart[], rows: number): WrittenAnswer {
  const text = parts.map((part) => (typeof part === "string" ? part : part.figure)).join("");
  const count = `${formatCount(rows)} ${rows === 1 ? "row" : "rows"}.`;
  return { parts, text, detail: `${count} ${DETAIL}` };
}

const figure = (value: unknown, row: number): AnswerPart => ({ figure: formatFigure(value), row });

function extremes(result: ResultTable, measure: number) {
  let high: number | null = null;
  let low: number | null = null;
  result.rows.forEach((row, index) => {
    const value = asNumber(row[measure]);
    if (value === null) return;
    if (high === null || value > (asNumber(result.rows[high][measure]) ?? -Infinity)) high = index;
    if (low === null || value < (asNumber(result.rows[low][measure]) ?? Infinity)) low = index;
  });
  return { high, low };
}

/**
 * Decision 6 in CLAUDE.md: the answer is composed here, from the result, with no model call.
 * Every sentence states only what the rows show, so it cannot invent a cause or a trend.
 */
export function writeAnswer(result: ResultTable): WrittenAnswer {
  const rows = result.rows;
  if (rows.length === 0) return finish(["No rows matched the query."], 0);

  const kinds = kindsOf(result);
  const names = result.columns.map(({ name }) => name);
  const measure = kinds.indexOf("number");
  const key = kinds.findIndex((kind, index) => index !== measure && kind !== "number");

  if (rows.length === 1) {
    const parts: AnswerPart[] = [];
    names.forEach((name, index) => {
      if (index > 0) parts.push("; ");
      parts.push(`${name}: `);
      parts.push(kinds[index] === "number" ? figure(rows[0][index], 0) : showValue(rows[0][index]));
    });
    parts.push(".");
    return finish(parts, 1);
  }

  if (measure < 0) {
    const shown = rows.slice(0, 3).map((row) => showValue(row[key >= 0 ? key : 0]));
    const more = rows.length - shown.length;
    return finish([`${shown.join(", ")}${more > 0 ? ` and ${formatCount(more)} more` : ""}.`], rows.length);
  }

  const measureName = names[measure];
  // A series in date order reads as a change from first to last.
  if (key >= 0 && kinds[key] === "date") {
    const dates = rows.map((row) => String(row[key] ?? ""));
    const ascending = dates.every((date, index) => index === 0 || dates[index - 1] <= date);
    const first = asNumber(rows[0][measure]);
    const last = asNumber(rows.at(-1)?.[measure]);
    if (ascending && first !== null && last !== null) {
      const parts: AnswerPart[] = [
        `${measureName} went from `,
        figure(first, 0),
        ` on ${dates[0]} to `,
        figure(last, rows.length - 1),
        ` on ${dates.at(-1)}`,
      ];
      if (first !== 0) {
        const change = ((last - first) / Math.abs(first)) * 100;
        parts.push(`, ${change >= 0 ? "up" : "down"} ${Math.abs(change).toFixed(1)}%`);
      }
      parts.push(".");
      return finish(parts, rows.length);
    }
  }

  const { high, low } = extremes(result, measure);
  if (high === null || low === null) return finish([`${measureName} is empty in every row.`], rows.length);
  const label = (index: number) => (key >= 0 ? showValue(rows[index][key]) : `row ${index + 1}`);
  if (asNumber(rows[high][measure]) === asNumber(rows[low][measure])) {
    return finish([`${measureName} is `, figure(rows[high][measure], high), " in every row."], rows.length);
  }
  return finish(
    [
      `Highest ${measureName}: ${label(high)} at `,
      figure(rows[high][measure], high),
      `. Lowest: ${label(low)} at `,
      figure(rows[low][measure], low),
      ".",
    ],
    rows.length,
  );
}
