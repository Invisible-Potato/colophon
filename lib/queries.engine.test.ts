import { describe, expect, it } from "vitest";
import { startNodeEngine } from "../test/node-duckdb";
import { createSqlClient } from "./duck/client";
import { describeTable, profileSql, readProfile } from "./duck/load";
import { previewSql, starterQueries } from "./queries";

describe("queries to start from", () => {
  it("come from the column types, and every one passes the guard and runs", async () => {
    // The names need quoting: a space, a quote mark and a reserved word.
    const engine = await startNodeEngine({}, [
      `CREATE TABLE "my ""sales""" AS SELECT * FROM (VALUES
        (DATE '2025-01-10', 'North', 7, 10.5), (DATE '2025-02-10', 'North', 8, 20.0),
        (DATE '2025-02-12', 'South', 9, 40.0), (DATE '2025-03-01', 'South', 10, NULL)
      ) t("order", "sales area", order_id, price)`,
    ]);
    const table = 'my "sales"';
    const { runGuarded } = createSqlClient(engine, () => [table]);
    const described = await describeTable(engine, table);
    const { columns } = readProfile(await runGuarded(profileSql(table, described)), described);
    const queries = starterQueries(table, columns);
    expect(queries.map(({ title }) => title)).toEqual([
      "Rows for each sales area",
      "Average price by month",
      "Average price by sales area, largest 8",
      "The 10 highest price rows",
    ]);
    const rows: unknown[][][] = [];
    for (const { sql } of [...queries, { sql: previewSql(table, 2) }]) {
      const outcome = await runGuarded(sql);
      if (outcome.status !== "ok") throw new Error(`${sql}: ${outcome.status}`);
      rows.push(outcome.result.rows);
    }
    expect(rows[0]).toEqual(expect.arrayContaining([["North", 2], ["South", 2]]));
    // The highest first, and a missing price is not one of them.
    expect(rows[3].map((row) => row[3])).toEqual([40, 20, 10.5]);
    expect(rows[4]).toHaveLength(2);
  }, 60_000);

  it("still offers one for a table with nothing to group or average", () => {
    const queries = starterQueries("t", [{ name: "order_id", type: "BIGINT", missing: 0, distinct: 4, sample: null }]);
    expect(queries).toEqual([{ title: "How many rows there are", sql: 'SELECT count(*) AS "rows"\nFROM "t"' }]);
  });
});
