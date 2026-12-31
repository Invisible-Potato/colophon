import type { GuardedResult } from "../duck/client";
import { quoteIdentifier, quoteStringLiteral } from "../duck/sql-quote";
import { formatCount } from "../format";
import type { Fix, ResultTable } from "../types";
import {
  canHoldNegative,
  DATE_FORMATS,
  DATE_SHAPE,
  fixExpression,
  isNumericType,
  isTextSentinel,
  isTextType,
  NUMBER_SENTINELS,
  textToDate,
  textToNumber,
  totalRowCondition,
  type SourceColumn,
} from "./apply";

export type RunSql = (sql: string) => Promise<GuardedResult>;

export type Detection = {
  fixes: Fix[];
  rawRows: number | null;
  /** Columns a check could not finish on. Saying nothing would read as "clean". */
  unchecked: string[];
};

type Row = Record<string, unknown>;
type Draft = Pick<Fix, "column" | "defect" | "evidence" | "affected" | "params">;

const NUMERIC_SHARE = 0.8;
const DATE_SHARE = 0.5;
const TOTAL_TOLERANCE = 0.01;
const AMBIGUOUS_DATE_PAIRS = [
  [2, 3],
  [4, 5],
] as const;

const DEFECT_ORDER: readonly Fix["defect"][] = [
  "date-format",
  "totals-row",
  "numeric-as-text",
  "null-sentinel",
  "case-variants",
  "trailing-space",
];

class CheckStopped extends Error {}

const count = (value: unknown) => Number(value ?? 0);
const shown = (value: unknown) => {
  const text = String(value ?? "");
  return JSON.stringify(text.length > 40 ? `${text.slice(0, 40)}…` : text);
};
const plural = (amount: number, one: string, many: string) => (amount === 1 ? one : many);

function rowsOf({ columns, rows }: ResultTable): Row[] {
  return rows.map((row) => Object.fromEntries(columns.map(({ name }, index) => [name, row[index]])));
}

function lostValues(amount: number, example: unknown) {
  if (amount === 0) return "";
  const noun = plural(amount, "other value", "other values");
  return ` · ${formatCount(amount)} ${noun} such as ${shown(example)} would become empty`;
}

type TextSurvey = { numericLike: boolean; dateLike: boolean; drafts: Draft[] };

function readTextSurvey(name: string, row: Row): TextSurvey {
  const present = count(row.present);
  const sentinels = count(row.sentinels);
  const numeric = count(row.numeric);
  const candidates = present - sentinels;
  const numericLike =
    numeric > 0 && count(row.leading_zero) === 0 && numeric / Math.max(candidates, 1) >= NUMERIC_SHARE;
  const dateLike = !numericLike && count(row.date_shaped) / Math.max(candidates, 1) >= DATE_SHARE;
  const drafts: Draft[] = [];

  if (numericLike) {
    const unreadable = count(row.unreadable);
    drafts.push({
      column: name,
      defect: "numeric-as-text",
      affected: numeric,
      evidence: `${shown(row.numeric_example)} is stored as text${lostValues(unreadable, row.unreadable_example)}`,
    });
    if (sentinels >= 2) {
      drafts.push({
        column: name,
        defect: "null-sentinel",
        affected: sentinels,
        evidence: `${shown(row.sentinel_example)} stands in for a missing number`,
      });
    }
  } else if (!dateLike && count(row.padded) > 0) {
    drafts.push({
      column: name,
      defect: "trailing-space",
      affected: count(row.padded),
      evidence: `${shown(row.padded_example)} has spaces around it`,
    });
  }
  return { numericLike, dateLike, drafts };
}

function textSurveySql(raw: string, name: string) {
  const column = quoteIdentifier(name);
  const text = `trim(${column})`;
  const number = textToNumber(column);
  const sentinel = isTextSentinel(column);
  const unreadable = `${column} IS NOT NULL AND (${number}) IS NULL AND NOT (${sentinel})`;
  const shape = `regexp_matches(${text}, ${quoteStringLiteral(DATE_SHAPE)})`;
  return `SELECT
    count(${column}) AS present,
    count(*) FILTER (WHERE ${column} <> ${text}) AS padded,
    min(${column}) FILTER (WHERE ${column} <> ${text}) AS padded_example,
    count(*) FILTER (WHERE ${sentinel}) AS sentinels,
    min(${text}) FILTER (WHERE ${sentinel}) AS sentinel_example,
    count(${number}) AS numeric,
    coalesce(
      min(${text}) FILTER (WHERE (${number}) IS NOT NULL AND contains(${column}, ',')),
      min(${text}) FILTER (WHERE (${number}) IS NOT NULL)
    ) AS numeric_example,
    count(*) FILTER (WHERE regexp_matches(${text}, '^[+-]?0[0-9]')) AS leading_zero,
    count(*) FILTER (WHERE ${unreadable}) AS unreadable,
    min(${text}) FILTER (WHERE ${unreadable}) AS unreadable_example,
    count(*) FILTER (WHERE ${shape}) AS date_shaped
  FROM ${quoteIdentifier(raw)}`;
}

function dateSql(raw: string, name: string) {
  const column = quoteIdentifier(name);
  const parsed = (index: number) => `try_strptime(t, ${quoteStringLiteral(DATE_FORMATS[index])})`;
  const perFormat = DATE_FORMATS.flatMap((_, index) => [
    `count(${parsed(index)}) AS f${index}`,
    `min(t) FILTER (WHERE ${parsed(index)} IS NOT NULL) AS e${index}`,
  ]);
  const perPair = AMBIGUOUS_DATE_PAIRS.flatMap(([first, second], index) => [
    `count(*) FILTER (WHERE ${parsed(first)} IS NOT NULL AND ${parsed(second)} IS NULL) AS first_only${index}`,
    `count(*) FILTER (WHERE ${parsed(second)} IS NOT NULL AND ${parsed(first)} IS NULL) AS second_only${index}`,
  ]);
  return `WITH v AS (
    SELECT trim(${column}) AS t FROM ${quoteIdentifier(raw)}
    WHERE ${column} IS NOT NULL AND regexp_matches(trim(${column}), ${quoteStringLiteral(DATE_SHAPE)})
  )
  SELECT ${[...perFormat, ...perPair].join(", ")} FROM v`;
}

/** Day-first and month-first are only chosen when the values themselves prove which it is. */
function chooseDateFormats(row: Row) {
  const excluded = new Set<number>();
  AMBIGUOUS_DATE_PAIRS.forEach(([first, second], index) => {
    const firstOnly = count(row[`first_only${index}`]);
    const secondOnly = count(row[`second_only${index}`]);
    if (firstOnly === 0 || secondOnly > 0) excluded.add(first);
    if (secondOnly === 0 || firstOnly > 0) excluded.add(second);
  });
  return DATE_FORMATS.flatMap((format, index) =>
    !excluded.has(index) && count(row[`f${index}`]) > 0
      ? [{ format, amount: count(row[`f${index}`]), example: row[`e${index}`] }]
      : [],
  ).sort((a, b) => b.amount - a.amount);
}

function lostDatesSql(raw: string, name: string, formats: readonly string[]) {
  const column = quoteIdentifier(name);
  const lost = `${column} IS NOT NULL AND (${textToDate(column, formats)}) IS NULL`;
  return `SELECT count(*) FILTER (WHERE ${lost}) AS lost, min(trim(${column})) FILTER (WHERE ${lost}) AS example
  FROM ${quoteIdentifier(raw)}`;
}

function readDates(
  name: string,
  chosen: ReturnType<typeof chooseDateFormats>,
  lost: Row,
): Draft {
  const parsed = chosen.reduce((sum, { amount }) => sum + amount, 0);
  return {
    column: name,
    defect: "date-format",
    affected: parsed - chosen[0].amount,
    evidence: `${chosen[1].example} beside ${chosen[0].example}${lostValues(count(lost.lost), lost.example)}`,
    params: { formats: chosen.map(({ format }) => format) },
  };
}

function caseSql(raw: string, name: string) {
  const column = quoteIdentifier(name);
  return `WITH spellings AS (
    SELECT upper(trim(${column})) AS k, trim(${column}) AS v, count(*) AS n
    FROM ${quoteIdentifier(raw)} WHERE ${column} IS NOT NULL GROUP BY 1, 2
  ),
  merged AS (
    SELECT k, sum(n) AS group_rows, coalesce(sum(n) FILTER (WHERE v <> k), 0) AS changed
    FROM spellings GROUP BY k HAVING count(*) > 1
  ),
  ranked AS (
    SELECT k, row_number() OVER (ORDER BY group_rows DESC, k) AS position,
      CAST(sum(changed) OVER () AS BIGINT) AS affected
    FROM merged
  )
  SELECT s.v AS spelling, s.n AS spelling_rows, r.affected AS affected
  FROM ranked r JOIN spellings s ON r.k = s.k
  WHERE r.position = 1 ORDER BY s.n DESC, s.v LIMIT 3`;
}

function numberSql(raw: string, name: string) {
  const column = quoteIdentifier(name);
  const values = NUMBER_SENTINELS.join(", ");
  return `SELECT
    count(*) FILTER (WHERE ${column} IN (${values})) AS sentinels,
    min(${column}) FILTER (WHERE ${column} IN (${values})) AS sentinel,
    CAST(min(${column}) FILTER (WHERE ${column} NOT IN (${values})) AS DOUBLE) AS lowest
  FROM ${quoteIdentifier(raw)}`;
}

function totalsSql(raw: string, numbers: readonly { name: string; value: string }[], keys: readonly string[]) {
  const label = `coalesce(${keys.map((key) => `CAST(${quoteIdentifier(key)} AS VARCHAR)`).join(", ")}, NULL)`;
  const near = (index: number) =>
    `coalesce(s${index} <> 0 AND abs(n${index} - s${index}) <= ${TOTAL_TOLERANCE} * abs(s${index}), false)`;
  return `WITH flagged AS (
    SELECT (${totalRowCondition(keys)}) AS is_total, ${label} AS label,
      ${numbers.map(({ value }, index) => `${value} AS n${index}`).join(", ")}
    FROM ${quoteIdentifier(raw)}
  ),
  sums AS (
    SELECT count(*) FILTER (WHERE NOT is_total) AS other_rows,
      ${numbers.map((_, index) => `sum(n${index}) FILTER (WHERE NOT is_total) AS s${index}`).join(", ")}
    FROM flagged
  )
  SELECT count(*) AS candidates,
    count(*) FILTER (WHERE ${numbers.map((_, index) => near(index)).join(" OR ")}) AS matched,
    max(other_rows) AS other_rows, min(label) AS label,
    ${numbers.map((_, index) => `max(n${index}) FILTER (WHERE ${near(index)}) AS hit${index}`).join(", ")}
  FROM flagged CROSS JOIN sums WHERE is_total`;
}

function readTotals(row: Row, numbers: readonly { name: string }[], keys: string[]): Draft | null {
  const candidates = count(row.candidates);
  if (candidates === 0 || count(row.matched) !== candidates || count(row.other_rows) < 2) return null;
  const hit = numbers.findIndex((_, index) => row[`hit${index}`] !== null && row[`hit${index}`] !== undefined);
  if (hit < 0) return null;
  const rowName = row.label ? `The ${shown(row.label)} row` : "A row with no labels";
  return {
    column: "*",
    defect: "totals-row",
    affected: candidates,
    evidence: `${rowName} has ${numbers[hit].name} ${formatCount(Number(row[`hit${hit}`]))}, the sum of the other rows`,
    params: { keyColumns: keys },
  };
}

/** Runs the six checks over the untouched raw table. Every query goes through `run`. */
export async function detectDefects(
  run: RunSql,
  raw: string,
  columns: readonly SourceColumn[],
): Promise<Detection> {
  const drafts: Draft[] = [];
  const unchecked = new Set<string>();
  const numericText = new Set<string>();

  async function query(sql: string, subject: string): Promise<Row[] | null> {
    const outcome = await run(sql);
    if (outcome.status === "ok") return rowsOf(outcome.result);
    unchecked.add(subject);
    // One slow check already cost ten seconds, so the remaining ones are not attempted.
    if (outcome.status === "timed-out") throw new CheckStopped();
    return null;
  }

  async function checkText(name: string) {
    const [row] = (await query(textSurveySql(raw, name), name)) ?? [];
    if (!row || count(row.present) === 0) return;
    const survey = readTextSurvey(name, row);
    drafts.push(...survey.drafts);
    if (survey.numericLike) {
      numericText.add(name);
    } else if (survey.dateLike) {
      const [dates] = (await query(dateSql(raw, name), name)) ?? [];
      const chosen = dates ? chooseDateFormats(dates) : [];
      if (chosen.length >= 2) {
        const formats = chosen.map(({ format }) => format);
        const [lost] = (await query(lostDatesSql(raw, name, formats), name)) ?? [];
        if (lost) drafts.push(readDates(name, chosen, lost));
      }
    } else {
      const spellings = (await query(caseSql(raw, name), name)) ?? [];
      if (spellings.length > 0) {
        drafts.push({
          column: name,
          defect: "case-variants",
          affected: count(spellings[0].affected),
          evidence: spellings
            .map(({ spelling, spelling_rows: rows }) => `${String(spelling)} ${formatCount(count(rows))}`)
            .join(" · "),
        });
      }
    }
  }

  async function checkNumber(name: string) {
    const [row] = (await query(numberSql(raw, name), name)) ?? [];
    if (!row || count(row.sentinels) < 2 || row.lowest === null || count(row.lowest) < 0) return;
    drafts.push({
      column: name,
      defect: "null-sentinel",
      affected: count(row.sentinels),
      evidence: `${String(row.sentinel)} sits among values no lower than ${formatCount(count(row.lowest))}`,
    });
  }

  async function checkTotals() {
    const numbers = columns.flatMap(({ name, type }) => {
      if (numericText.has(name)) return [{ name, value: `(${textToNumber(quoteIdentifier(name))})` }];
      return isNumericType(type) ? [{ name, value: `CAST(${quoteIdentifier(name)} AS DOUBLE)` }] : [];
    });
    const keys = columns
      .filter(({ name, type }) => !isNumericType(type) && !numericText.has(name))
      .map(({ name }) => name);
    if (numbers.length === 0 || keys.length === 0) return;
    const [row] = (await query(totalsSql(raw, numbers, keys), "total rows")) ?? [];
    const draft = row && readTotals(row, numbers, keys);
    if (draft) drafts.push(draft);
  }

  let rawRows: number | null = null;
  try {
    const [size] = (await query(`SELECT count(*) AS n FROM ${quoteIdentifier(raw)}`, "row count")) ?? [];
    rawRows = size ? count(size.n) : null;
    for (const { name, type } of columns) {
      if (isTextType(type)) await checkText(name);
      else if (canHoldNegative(type)) await checkNumber(name);
    }
    await checkTotals();
  } catch (error) {
    if (!(error instanceof CheckStopped)) throw error;
  }

  const position = (column: string) => columns.findIndex(({ name }) => name === column);
  const fixes = drafts
    .sort(
      (a, b) =>
        DEFECT_ORDER.indexOf(a.defect) - DEFECT_ORDER.indexOf(b.defect) ||
        position(a.column) - position(b.column),
    )
    .map((draft): Fix => {
      const fix: Fix = { ...draft, id: `${draft.defect}:${draft.column}`, state: "undone", sql: "" };
      return { ...fix, sql: fixExpression(fix, columns) };
    });
  return { fixes, rawRows, unchecked: [...unchecked] };
}

export type FixCopy = { problem: string; actionLabel: string; fixedLabel: string };

/** The six checks by name, so a clean file can say what was looked for and not only that nothing was found. */
export const DEFECT_CHECKS: Record<Fix["defect"], string> = {
  "date-format": "Dates written two ways",
  "totals-row": "Total rows among the data",
  "numeric-as-text": "Numbers stored as text",
  "case-variants": "Names that differ only in capitals",
  "trailing-space": "Stray spaces",
  "null-sentinel": "Placeholders such as N/A",
};

export function describeFix({ defect, affected }: Pick<Fix, "defect" | "affected">): FixCopy {
  const amount = formatCount(affected);
  const one = affected === 1;
  switch (defect) {
    case "date-format":
      return {
        problem: `${amount} ${one ? "date is" : "dates are"} written a second way`,
        actionLabel: "Reparse dates",
        fixedLabel: "Reparsed as dates",
      };
    case "totals-row":
      return {
        problem: `${one ? "A total row" : `${amount} total rows`} would double every sum`,
        actionLabel: one ? "Remove row" : "Remove rows",
        fixedLabel: one ? "Row removed" : "Rows removed",
      };
    case "numeric-as-text":
      return {
        problem: `Stored as text in ${amount} ${one ? "row" : "rows"}`,
        actionLabel: "Convert to number",
        fixedLabel: "Converted to number",
      };
    case "null-sentinel":
      return {
        problem: `${amount} ${one ? "placeholder is" : "placeholders are"} stored as ${one ? "a value" : "values"}`,
        actionLabel: "Mark as missing",
        fixedLabel: "Marked as missing",
      };
    case "case-variants":
      return {
        problem: `${amount} ${one ? "value differs" : "values differ"} only by capital letters`,
        actionLabel: "Merge spellings",
        fixedLabel: "Spellings merged",
      };
    case "trailing-space":
      return {
        problem: `${amount} ${one ? "value has" : "values have"} stray spaces`,
        actionLabel: "Trim spaces",
        fixedLabel: "Spaces trimmed",
      };
  }
}
