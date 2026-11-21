import type { PlanReply } from "./agent/schema";
import { columnRoles, words } from "./columns";
import { quoteIdentifier } from "./duck/sql-quote";
import type { ColumnMeta } from "./types";

/**
 * The Dashboard is chosen from the column types alone: no model call, nothing sent. Each tile
 * and chart is a fixed shape of query over the loaded table, run through the guard.
 */
export type Kpi = { id: string; label: string; sql: string; shape: "number" | "range" };
export type ChartPlan = { id: string; title: string; sql: string; suggestion: NonNullable<PlanReply["chart"]> };
export type DashboardPlan = { kpis: Kpi[]; charts: ChartPlan[] };

export const MAX_BARS = 8;

export function dashboardPlan(table: string, columns: readonly ColumnMeta[]): DashboardPlan {
  const roles = columnRoles(columns);
  const t = quoteIdentifier(table);
  const kpis: Kpi[] = [{ id: "rows", label: "Rows", sql: `SELECT count(*) AS n FROM ${t}`, shape: "number" }];
  const charts: ChartPlan[] = [];

  const measure = roles.measure;
  const valueLabel = measure ? `average ${words(measure)}` : "rows";
  const value = measure ? `CAST(avg(${quoteIdentifier(measure)}) AS DOUBLE)` : "count(*)";

  if (measure) {
    kpis.push({
      id: "measure",
      label: `Average ${words(measure)}`,
      sql: `SELECT CAST(avg(${quoteIdentifier(measure)}) AS DOUBLE) AS value FROM ${t}`,
      shape: "number",
    });
  }
  if (roles.group) {
    kpis.push({
      id: "group",
      label: `Different ${words(roles.group)} values`,
      sql: `SELECT count(DISTINCT ${quoteIdentifier(roles.group)}) AS n FROM ${t}`,
      shape: "number",
    });
  }
  if (roles.date) {
    const d = quoteIdentifier(roles.date);
    kpis.push({
      id: "dates",
      label: `${words(roles.date)} range`.replace(/^./, (first) => first.toUpperCase()),
      sql: `SELECT CAST(min(${d}) AS VARCHAR) AS first, CAST(max(${d}) AS VARCHAR) AS last FROM ${t}`,
      shape: "range",
    });
    charts.push({
      id: "over-time",
      title: `${valueLabel.replace(/^./, (first) => first.toUpperCase())} by month`,
      sql: `SELECT CAST(date_trunc('month', ${d}) AS DATE) AS month, ${value} AS ${quoteIdentifier(valueLabel)}
FROM ${t} WHERE ${d} IS NOT NULL GROUP BY 1 ORDER BY 1`,
      suggestion: { mark: "line", x: "month", y: valueLabel, rationale: "how it changes over time" },
    });
  }
  if (roles.group) {
    const g = quoteIdentifier(roles.group);
    charts.push({
      id: "by-group",
      title: `${valueLabel.replace(/^./, (first) => first.toUpperCase())} by ${words(roles.group)}, largest ${MAX_BARS}`,
      sql: `SELECT ${g}, ${value} AS ${quoteIdentifier(valueLabel)}
FROM ${t} WHERE ${g} IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT ${MAX_BARS}`,
      suggestion: { mark: "bar", x: roles.group, y: valueLabel, rationale: "compare groups" },
    });
  }
  return { kpis, charts };
}
