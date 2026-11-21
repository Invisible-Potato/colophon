import { describe, expect, it } from "vitest";
import { startNodeEngine } from "../test/node-duckdb";
import { buildChartSpec, chartMark } from "./chart";
import { createSqlClient } from "./duck/client";
import { describeTable, profileSql, readProfile } from "./duck/load";
import { dashboardPlan } from "./dashboard";
import { takeDraft, setDraft } from "./handoff";

describe("the dashboard plan", () => {
  it("chooses figures and charts from the column types, and every query passes the guard and runs", async () => {
    const engine = await startNodeEngine({}, [
      `CREATE TABLE sales AS SELECT * FROM (VALUES
        (DATE '2025-01-10', 'North', 7, 10.5), (DATE '2025-02-10', 'North', 8, 20.0),
        (DATE '2025-02-12', 'South', 9, 40.0), (DATE '2025-03-01', NULL, 10, 60.0)
      ) t(day, area, order_id, price)`,
    ]);
    const { runGuarded } = createSqlClient(engine, () => ["sales"]);
    const described = await describeTable(engine, "sales");
    const profile = readProfile(await runGuarded(profileSql("sales", described)), described);
    const plan = dashboardPlan("sales", profile.columns);

    expect(plan.kpis.map(({ label }) => label)).toEqual(["Rows", "Average price", "Different area values", "Day range"]);
    expect(plan.charts.map(({ title }) => title)).toEqual(["Average price by month", "Average price by area, largest 8"]);

    const figures: unknown[] = [];
    for (const { sql } of plan.kpis) {
      const outcome = await runGuarded(sql);
      if (outcome.status !== "ok") throw new Error(`${sql}: ${outcome.status}`);
      figures.push(outcome.result.rows[0]);
    }
    expect(figures).toEqual([[4], [32.625], [2], ["2025-01-10", "2025-03-01"]]);

    const marks: (string | null)[] = [];
    for (const chart of plan.charts) {
      const outcome = await runGuarded(chart.sql);
      if (outcome.status !== "ok") throw new Error(`${chart.sql}: ${outcome.status}`);
      marks.push(chartMark(buildChartSpec(chart.suggestion, outcome.result, chart.title)));
    }
    expect(marks).toEqual(["line", "bar"]);
  }, 60_000);

  it("still has a row count for a table with nothing to average or group", () => {
    const plan = dashboardPlan("t", [{ name: "order_id", type: "BIGINT", missing: 0, distinct: 4, sample: null }]);
    expect(plan.kpis.map(({ id }) => id)).toEqual(["rows"]);
    expect(plan.charts).toEqual([]);
  });
});

describe("handing a draft to another page", () => {
  it("gives it once, to the page it was meant for", () => {
    setDraft({ target: "sql", text: "SELECT 1", run: true });
    expect(takeDraft("question")).toBeNull();
    expect(takeDraft("sql")).toEqual({ target: "sql", text: "SELECT 1", run: true });
    expect(takeDraft("sql")).toBeNull();
  });
});
