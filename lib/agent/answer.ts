import { formatCount } from "../format";
import type { ResultTable } from "../types";
import { asNumber, calendarPart, formatFigure, kindsOf, showValue } from "./result-shape";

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

/** "price went from 48.2 on 2025-01-01 to 64.6 on 2025-03-01, up 34.0%.", or null when an end is empty. */
function changeOverTime(result: ResultTable, measure: number, when: (row: number) => string): AnswerPart[] | null {
  const end = result.rows.length - 1;
  const first = asNumber(result.rows[0][measure]);
  const last = asNumber(result.rows[end][measure]);
  if (first === null || last === null) return null;
  const name = result.columns[measure].name;
  const parts: AnswerPart[] = [`${name} went from `, figure(first, 0), ` ${when(0)} to `, figure(last, end), ` ${when(end)}`];
  if (first !== 0) {
    const change = ((last - first) / Math.abs(first)) * 100;
    parts.push(`, ${change >= 0 ? "up" : "down"} ${Math.abs(change).toFixed(1)}%`);
  }
  parts.push(".");
  return parts;
}

/**
 * Decision 6 in CLAUDE.md: the answer is composed here, from the result, with no model call.
 * Every sentence states only what the rows show, so it cannot invent a cause or a trend.
 */
export function writeAnswer(result: ResultTable): WrittenAnswer {
  const rows = result.rows;
  if (rows.length === 0) return finish(["No rows matched the query."], 0);

  const names = result.columns.map(({ name }) => name);
  const calendar = names.map((_, index) => calendarPart(result, index));
  const calendarKeys = calendar.flatMap((part, index) => (part ? [index] : []));
  const kinds = kindsOf(result);
  const measure = kinds.findIndex((kind, index) => kind === "number" && !calendar[index]);
  const key = kinds.findIndex((kind) => kind !== "number");
  /** What names a row: its text or date, or its calendar columns, as in "2026" or "year 2026, month 10". */
  const label = (row: number) => {
    if (key >= 0) return showValue(rows[row][key]);
    if (calendarKeys.length === 0) return `row ${row + 1}`;
    if (calendarKeys.length === 1 && calendar[calendarKeys[0]] === "year") return showValue(rows[row][calendarKeys[0]]);
    return calendarKeys.map((index) => `${names[index]} ${showValue(rows[row][index])}`).join(", ");
  };

  if (rows.length === 1) {
    const parts: AnswerPart[] = [];
    names.forEach((name, index) => {
      if (index > 0) parts.push("; ");
      parts.push(`${name}: `);
      const value = rows[0][index];
      if (calendar[index]) parts.push({ figure: showValue(value), row: 0 });
      else parts.push(kinds[index] === "number" ? figure(value, 0) : showValue(value));
    });
    parts.push(".");
    return finish(parts, 1);
  }

  if (measure < 0) {
    const shown = rows
      .slice(0, 3)
      .map((row, index) => (key < 0 && calendarKeys.length === 0 ? showValue(row[0]) : label(index)));
    const more = rows.length - shown.length;
    return finish([`${shown.join(", ")}${more > 0 ? ` and ${formatCount(more)} more` : ""}.`], rows.length);
  }

  const measureName = names[measure];
  // A series in date order, or with one row for each year in order, reads as a change from first to last.
  if (key >= 0 && kinds[key] === "date") {
    const dates = rows.map((row) => String(row[key] ?? ""));
    const ascending = dates.every((date, index) => index === 0 || dates[index - 1] <= date);
    const parts = ascending ? changeOverTime(result, measure, (row) => `on ${dates[row]}`) : null;
    if (parts) return finish(parts, rows.length);
  } else if (key < 0 && calendarKeys.length === 1 && calendar[calendarKeys[0]] === "year") {
    const years = rows.map((row) => asNumber(row[calendarKeys[0]]));
    const ascending = years.every((year, index) => year !== null && (index === 0 || (years[index - 1] ?? year) < year));
    const parts = ascending ? changeOverTime(result, measure, (row) => `in ${years[row]}`) : null;
    if (parts) return finish(parts, rows.length);
  }

  const { high, low } = extremes(result, measure);
  if (high === null || low === null) return finish([`${measureName} is empty in every row.`], rows.length);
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
