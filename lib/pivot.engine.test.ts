import { beforeAll, describe, expect, it } from "vitest";
import { startNodeEngine } from "../test/node-duckdb";
import { createSqlClient, type DuckEngine } from "./duck/client";
import { describeTable } from "./duck/load";
import { ALL, drillSql, filterValuesSql, keyOf, pivotCsv, pivotSql, readPivot, type PivotSpec } from "./pivot";

let engine: DuckEngine;
let run: ReturnType<typeof createSqlClient>["runGuarded"];
let columns: { name: string; type: string }[];

const HOSTILE = 'area"; DROP TABLE sales; --';

beforeAll(async () => {
  engine = await startNodeEngine({}, [
    `CREATE TABLE sales AS SELECT * FROM (VALUES
      (DATE '2025-01-10', 'North', 'KG', 10.0),
      (DATE '2025-02-10', 'North', 'KG', 20.0),
      (DATE '2025-04-10', 'North', 'L', 30.0),
      (DATE '2025-01-15', 'South', 'KG', 40.0),
      (DATE '2025-05-15', 'South', NULL, 50.0),
      (DATE '2025-05-20', NULL, 'KG', 60.0)
    ) t(day, "${HOSTILE.replaceAll('"', '""')}", unit, price)`,
  ]);
  // The pivot runs through the guard like any other statement.
  ({ runGuarded: run } = createSqlClient(engine, () => ["sales"]));
  columns = await describeTable(engine, "sales");
}, 60_000);

const spec = (change: Partial<PivotSpec> = {}): PivotSpec => ({
  table: "sales",
  rows: { column: HOSTILE, bucket: null },
  columns: { column: "day", bucket: "quarter" },
  value: "price",
  aggregate: "avg",
  filter: null,
  ...change,
});

async function view(choice: PivotSpec) {
  const outcome = await run(pivotSql(choice, columns));
  if (outcome.status !== "ok") throw new Error(`${outcome.status}: ${JSON.stringify(outcome)}`);
  return readPivot(outcome.result, choice, columns);
}

describe("a pivot", () => {
  it("fills every cell and computes totals from the rows, not from other totals", async () => {
    const grid = await view(spec());
    expect(grid.rowKeys).toEqual(["North", "South", null]);
    expect(grid.columnKeys).toEqual(["2025 Q1", "2025 Q2"]);
    expect(grid.cells.get(`North|2025 Q1`)).toEqual({ value: 15, rows: 2 });
    expect(grid.cells.get(`${keyOf(null)}|2025 Q2`)).toEqual({ value: 60, rows: 1 });
    // North's total is the average of its three rows, 20, not the average of 15 and 30.
    expect(grid.rowTotals.get("North")).toEqual({ value: 20, rows: 3 });
    expect(grid.columnTotals.get("2025 Q2")).toEqual({ value: (30 + 50 + 60) / 3, rows: 3 });
    expect(grid.grand).toEqual({ value: 35, rows: 6 });
  });

  it("sums, counts, buckets by month, and works without columns", async () => {
    expect((await view(spec({ aggregate: "sum" }))).grand.value).toBe(210);
    expect((await view(spec({ aggregate: "count", value: null }))).cells.get("South|2025 Q2")).toEqual({ value: 1, rows: 1 });
    expect((await view(spec({ columns: { column: "day", bucket: "month" } }))).columnKeys).toEqual(["2025-01", "2025-02", "2025-04", "2025-05"]);
    const flat = await view(spec({ columns: null }));
    expect(flat.columnKeys).toEqual([]);
    expect(flat.rowTotals.get("South")).toEqual({ value: 45, rows: 2 });
  });

  it("applies a filter, including an empty value", async () => {
    expect((await view(spec({ filter: { column: "unit", value: "KG" } }))).grand).toEqual({ value: 32.5, rows: 4 });
    expect((await view(spec({ filter: { column: "unit", value: null } }))).grand).toEqual({ value: 50, rows: 1 });
  });

  it("opens the rows behind a cell, a total and an empty key", async () => {
    const choice = spec();
    const behind = async (key: { row: string | null; column: string | null }) => {
      const sql = drillSql(choice, columns, key);
      const [rows, count] = await Promise.all([run(sql.rows), run(sql.count)]);
      if (rows.status !== "ok" || count.status !== "ok") throw new Error("drill failed");
      return { rows: rows.result.rows.length, count: Number(count.result.rows[0][0]) };
    };
    expect(await behind({ row: "North", column: "2025 Q1" })).toEqual({ rows: 2, count: 2 });
    expect(await behind({ row: "North", column: ALL })).toEqual({ rows: 3, count: 3 });
    expect(await behind({ row: ALL, column: "2025 Q2" })).toEqual({ rows: 3, count: 3 });
    expect(await behind({ row: null, column: "2025 Q2" })).toEqual({ rows: 1, count: 1 });
    expect(await behind({ row: ALL, column: ALL })).toEqual({ rows: 6, count: 6 });
  });

  it("refuses names and choices that are not the table's", () => {
    expect(() => pivotSql(spec({ rows: { column: "nope", bucket: null } }), columns)).toThrow("does not match");
    expect(() => pivotSql(spec({ value: "unit" }), columns)).toThrow("does not match");
    expect(() => pivotSql(spec({ rows: { column: "unit", bucket: "quarter" } }), columns)).toThrow("does not match");
    expect(() => pivotSql(spec({ aggregate: "max" as never }), columns)).toThrow();
  });

  it("keeps a filter value as data", async () => {
    const outcome = await run(pivotSql(spec({ filter: { column: "unit", value: "KG' OR 1=1 --" } }), columns));
    expect(outcome.status).toBe("ok");
    if (outcome.status === "ok") expect(readPivot(outcome.result, spec(), columns).grand.rows).toBe(0);
  });

  it("lists values to filter by, most frequent first", async () => {
    const outcome = await run(filterValuesSql("sales", columns, "unit"));
    expect(outcome.status === "ok" && outcome.result.rows).toEqual([["KG", 4], ["L", 1], [null, 1]]);
  });

  it("exports the grid as shown", async () => {
    const choice = spec({ aggregate: "count", value: null });
    const csv = pivotCsv(await view(choice), choice, (value) => (value === null ? "" : String(value)));
    expect(csv.split("\n")).toEqual([
      `"area""; DROP TABLE sales; --",2025 Q1,2025 Q2,All`,
      "North,2,1,3",
      "South,1,1,2",
      "(empty),,1,1",
      "All,3,3,6",
    ]);
  });
});
