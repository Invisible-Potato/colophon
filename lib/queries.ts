import { columnRoles, words } from "./columns";
import { dashboardPlan } from "./dashboard";
import { quoteIdentifier } from "./duck/sql-quote";
import type { ColumnMeta } from "./types";

/** The first rows as they are, for a look at the table before asking about it. */
export const previewSql = (table: string, rows: number) => `SELECT *\nFROM ${quoteIdentifier(table)}\nLIMIT ${rows}`;

export type StarterQuery = { title: string; sql: string };

/** Queries to start from in SQL Lab, chosen from the column types like the Dashboard. Nothing is sent. */
export function starterQueries(table: string, columns: readonly ColumnMeta[]): StarterQuery[] {
  const { measure, group } = columnRoles(columns);
  const t = quoteIdentifier(table);
  const queries: StarterQuery[] = [];
  if (group) {
    const g = quoteIdentifier(group);
    queries.push({ title: `Rows for each ${words(group)}`, sql: `SELECT ${g}, count(*) AS "rows"\nFROM ${t}\nGROUP BY 1\nORDER BY 2 DESC` });
  }
  queries.push(...dashboardPlan(table, columns).charts.map(({ title, sql }) => ({ title, sql })));
  if (measure) {
    queries.push({
      title: `The 10 highest ${words(measure)} rows`,
      sql: `SELECT *\nFROM ${t}\nWHERE ${quoteIdentifier(measure)} IS NOT NULL\nORDER BY ${quoteIdentifier(measure)} DESC\nLIMIT 10`,
    });
  }
  if (queries.length === 0) queries.push({ title: "How many rows there are", sql: `SELECT count(*) AS "rows"\nFROM ${t}` });
  return queries;
}
