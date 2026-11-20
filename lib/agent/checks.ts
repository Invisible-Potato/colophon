import { describeFix } from "../clean/detect";
import { formatCount } from "../format";
import type { Check, ColumnMeta, Fix, ResultTable } from "../types";
import { columnKind } from "./result-shape";
import type { JoinKey } from "./schema";

/** Counted in the browser when a join key is confirmed, so an answer can say what a join drops. */
export type JoinStats = {
  key: JoinKey;
  leftRows: number;
  leftUnmatched: number;
  rightRows: number;
  rightUnmatched: number;
};

export type CheckContext = {
  question: string;
  sql: string;
  /** The table's profile. Used here, in the browser, and never sent anywhere. */
  profile: readonly ColumnMeta[];
  fixes: readonly Fix[];
  /** Columns whose suggested meaning has not been confirmed. */
  unconfirmed?: readonly string[];
  joinStats?: JoinStats | null;
};

const COMPARISON = /\b(which|compare|comparison|versus|vs\.?|most|least|highest|lowest|top|bottom|rank|biggest|smallest|largest|fastest|slowest|each|per|by)\b/i;
const AGGREGATE = /\b(sum|count|avg|average|mean|total)\s*\(/i;
const SEVERITY: Record<Check["kind"], number> = { good: 0, warning: 1, serious: 2, critical: 3 };

export const worstKind = (checks: readonly Pick<Check, "kind">[]): Check["kind"] =>
  checks.reduce<Check["kind"]>((worst, { kind }) => (SEVERITY[kind] > SEVERITY[worst] ? kind : worst), "good");

function timed(make: () => Omit<Check, "ms"> | null): Check | null {
  const started = performance.now();
  const check = make();
  return check ? { ...check, ms: Math.round(performance.now() - started) } : null;
}

const plural = (amount: number, one: string, many: string) => `${formatCount(amount)} ${amount === 1 ? one : many}`;

function nonEmpty(result: ResultTable): Omit<Check, "ms"> {
  return result.rows.length === 0
    ? { kind: "serious", label: "Result is empty", detail: "The query ran and matched no rows." }
    : { kind: "good", label: "Result is non-empty", detail: plural(result.rows.length, "row", "rows") };
}

function noEmptyColumn(result: ResultTable): Omit<Check, "ms"> | null {
  if (result.rows.length === 0) return null;
  const empty = result.columns
    .filter((_, index) => result.rows.every((row) => row[index] === null || row[index] === undefined))
    .map(({ name }) => name);
  return empty.length > 0
    ? { kind: "warning", label: "A column is entirely empty", detail: `No values in ${empty.join(", ")}` }
    : { kind: "good", label: "No column is entirely empty", detail: plural(result.columns.length, "column", "columns") };
}

function datesInRange(result: ResultTable, profile: readonly ColumnMeta[]): Omit<Check, "ms"> | null {
  const bounds = profile.flatMap(({ min, max }) => (min && max ? [{ min: min.slice(0, 10), max: max.slice(0, 10) }] : []));
  const dateColumns = result.columns.flatMap(({ type }, index) => (columnKind(type) === "date" ? [index] : []));
  if (bounds.length === 0 || dateColumns.length === 0 || result.rows.length === 0) return null;

  const dataMin = bounds.map(({ min }) => min).sort()[0];
  const dataMax = bounds.map(({ max }) => max).sort().at(-1) ?? dataMin;
  const values = dateColumns
    .flatMap((index) => result.rows.map((row) => row[index]))
    .filter((value): value is string => typeof value === "string")
    .map((value) => value.slice(0, 10))
    .sort();
  if (values.length === 0) return null;
  const [first, last] = [values[0], values.at(-1) ?? values[0]];
  return first < dataMin || last > dataMax
    ? { kind: "warning", label: "Dates outside the data", detail: `The result runs ${first} to ${last}; the data covers ${dataMin} to ${dataMax}` }
    : { kind: "good", label: "Dates fall inside the data", detail: `${first} to ${last}, within ${dataMin} to ${dataMax}` };
}

function plausibleGroups(result: ResultTable, profile: readonly ColumnMeta[]): Omit<Check, "ms"> | null {
  if (result.rows.length < 2) return null;
  for (const [index, column] of result.columns.entries()) {
    if (columnKind(column.type) !== "text") continue;
    const known = profile.find(({ name }) => name.toLowerCase() === column.name.toLowerCase());
    if (!known || known.distinct === null) continue;
    const groups = new Set(result.rows.map((row) => row[index])).size;
    // The profile's distinct count is an estimate, so allow it a little room.
    return groups > known.distinct * 1.1 + 1
      ? {
          kind: "warning",
          label: "More groups than the data has",
          detail: `${plural(groups, "value", "values")} of ${column.name} in the result, about ${formatCount(known.distinct)} in the data`,
        }
      : {
          kind: "good",
          label: "Group count is plausible",
          detail: `${plural(groups, "value", "values")} of ${column.name}, of about ${formatCount(known.distinct)} in the data`,
        };
  }
  return null;
}

function comparisonHasRows(result: ResultTable, question: string): Omit<Check, "ms"> | null {
  if (!COMPARISON.test(question) || result.rows.length === 0) return null;
  return result.rows.length === 1
    ? {
        kind: "warning",
        label: "One row for a comparison",
        detail: "The question compares, but one row came back, so there is nothing to compare it with",
      }
    : { kind: "good", label: "Several rows to compare", detail: plural(result.rows.length, "row", "rows") };
}

/** Whether SQL names a column or table, quoted or bare. */
export const mentions = (sql: string, name: string) =>
  sql.toLowerCase().includes(`"${name.toLowerCase().replaceAll('"', '""')}"`) ||
  new RegExp(`(^|[^\\w"])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\w"])`, "i").test(sql);

/** "Any answer joining these two will say how many rows it dropped" (the Dataset board). */
function joinDrops({ sql, joinStats }: CheckContext): Omit<Check, "ms"> | null {
  if (!joinStats) return null;
  const { key, leftRows, leftUnmatched, rightRows, rightUnmatched } = joinStats;
  if (!mentions(sql, key.left_table) || !mentions(sql, key.right_table)) return null;
  const on = `${key.left_table}.${key.left_column} = ${key.right_table}.${key.right_column}`;
  if (leftUnmatched === 0 && rightUnmatched === 0) {
    return { kind: "good", label: "Every row matches across the join", detail: `Joined on ${on}` };
  }
  return {
    kind: "warning",
    label: "The join leaves rows out",
    detail: `On ${on}, ${formatCount(leftUnmatched)} of ${formatCount(leftRows)} rows in ${key.left_table} and ${formatCount(rightUnmatched)} of ${formatCount(rightRows)} in ${key.right_table} have no match, so an inner join drops them`,
  };
}

function unconfirmedMeanings({ sql, unconfirmed = [] }: CheckContext): Omit<Check, "ms"> | null {
  const used = unconfirmed.filter((column) => mentions(sql, column));
  if (used.length === 0) return null;
  return {
    kind: "warning",
    label: "Unconfirmed column meaning",
    detail: `Uses ${used.join(", ")}, whose meaning has not been confirmed on the Dataset page`,
  };
}

/** An unfixed defect in a column the query reads is a caveat on the answer, not a footnote. */
function openDefects({ sql, fixes }: CheckContext): Omit<Check, "ms">[] {
  return fixes
    .filter((fix) => fix.state !== "applied")
    .filter((fix) => (fix.column === "*" ? AGGREGATE.test(sql) : mentions(sql, fix.column)))
    .map((fix) => ({
      kind: "warning" as const,
      label: fix.column === "*" ? "Open defect in all rows" : `Open defect in ${fix.column}`,
      detail: `${describeFix(fix).problem}, ${fix.state === "left" ? "left as is" : "not fixed"}. ${fix.evidence}`,
    }));
}

/** Cheap, deterministic, and run in the browser on the result alone (BUILD.md §12). */
export function runChecks(result: ResultTable, context: CheckContext): Check[] {
  const checks = [
    timed(() => nonEmpty(result)),
    timed(() => noEmptyColumn(result)),
    timed(() => datesInRange(result, context.profile)),
    timed(() => plausibleGroups(result, context.profile)),
    timed(() => comparisonHasRows(result, context.question)),
    timed(() => joinDrops(context)),
    timed(() => unconfirmedMeanings(context)),
  ].filter((check): check is Check => check !== null);
  const started = performance.now();
  const defects = openDefects(context).map((check) => ({ ...check, ms: Math.round(performance.now() - started) }));
  return [...checks, ...defects];
}

export function tally(checks: readonly Check[]) {
  const passed = checks.filter(({ kind }) => kind === "good").length;
  return { passed, caveats: checks.length - passed };
}
