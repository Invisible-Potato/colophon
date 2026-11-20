import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { startNodeEngine } from "../../test/node-duckdb";
import { createSqlClient, type DuckEngine } from "./client";
import { candidatePairs, countJoin, proposeJoinKeys } from "./join";
import { describeTable } from "./load";

let engine: DuckEngine;
let run: ReturnType<typeof createSqlClient>["runGuarded"];
let left: { table: string; columns: { name: string; type: string }[] };
let right: { table: string; columns: { name: string; type: string }[] };

beforeAll(async () => {
  engine = await startNodeEngine(
    {
      "dirty.csv": readFileSync("test/fixtures/dirty-prices.csv", "utf8"),
      "people.csv": readFileSync("test/fixtures/district-population.csv", "utf8"),
    },
    [
      "CREATE TABLE prices AS SELECT * FROM read_csv('dirty.csv')",
      "CREATE TABLE people AS SELECT * FROM read_csv('people.csv')",
    ],
  );
  // Every proposal query goes through the guard, which can read only these two tables.
  ({ runGuarded: run } = createSqlClient(engine, () => ["prices", "people"]));
  left = { table: "prices", columns: await describeTable(engine, "prices") };
  right = { table: "people", columns: await describeTable(engine, "people") };
}, 60_000);

describe("proposing a join key", () => {
  it("compares only columns of the same kind", () => {
    const pairs = candidatePairs(left.columns, right.columns).map(([a, b]) => `${a.name}=${b.name}`);
    expect(pairs).toContain("district=province");
    expect(pairs).toContain("stock=population");
    expect(pairs).not.toContain("district=population");
  });

  it("finds district = province from the values, though the names differ", async () => {
    const [best] = await proposeJoinKeys(run, left, right);
    expect(best).toEqual({ leftColumn: "district", rightColumn: "province", matched: 3, leftDistinct: 5, rightDistinct: 5 });
  });

  it("counts the rows a join would leave out on each side", async () => {
    const stats = await countJoin(run, { left_table: "prices", left_column: "district", right_table: "people", right_column: "province" });
    // "Manila " and "Cebu " with their spaces, and the total row's empty district; Iloilo and Baguio.
    expect(stats).toMatchObject({ leftRows: 9, leftUnmatched: 3, rightRows: 5, rightUnmatched: 2 });
  });

  it("proposes nothing when no values are shared", async () => {
    const lonely = { table: "people", columns: [{ name: "region_code", type: "VARCHAR" }] };
    expect(await proposeJoinKeys(run, { table: "prices", columns: [{ name: "unit", type: "VARCHAR" }] }, lonely)).toEqual([]);
  });
});
