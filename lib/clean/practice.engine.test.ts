import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { startNodeEngine } from "../../test/node-duckdb";
import { createSqlClient, type DuckEngine } from "../duck/client";
import { describeTable } from "../duck/load";
import type { Fix } from "../types";
import { buildCleanViewSql } from "./apply";
import { detectDefects } from "./detect";

// The labelled practice copy (harness/datasets.py) must be honest in both directions: the engine
// finds every defect injected into it, and fixing them gives back exactly the rows it was made from.
// That is what lets the gold set compare raw against cleaned using reference answers from the original rows.
const practice = readFileSync("public/datasets/wfp_food_prices_practice.csv", "utf8");
const reference = readFileSync("harness/gold/data/wfp_food_prices_practice_reference.csv", "utf8");

let engine: DuckEngine;
let fixes: Fix[];

const one = async (sql: string) => Number((await engine.query(sql)).rows[0][0]);

beforeAll(async () => {
  engine = await startNodeEngine({ "practice.csv": practice, "reference.csv": reference }, [
    "CREATE TABLE wfp_food_prices_practice_raw AS SELECT * FROM read_csv('practice.csv')",
    "CREATE TABLE reference AS SELECT * FROM read_csv('reference.csv')",
  ]);
  const raw = "wfp_food_prices_practice_raw";
  const columns = await describeTable(engine, raw);
  ({ fixes } = await detectDefects(createSqlClient(engine, () => [raw]).runGuarded, raw, columns));
  const applied = fixes.map((fix) => ({ ...fix, state: "applied" as const }));
  await engine.query(buildCleanViewSql("wfp_food_prices_practice", columns, applied));
}, 120_000);

describe("the labelled practice copy", () => {
  it("has exactly the injected defects, and the engine finds each one", () => {
    expect(Object.fromEntries(fixes.map((fix) => [fix.id, fix.affected]))).toEqual({
      "date-format:date": 382,
      "totals-row:*": 1,
      "numeric-as-text:price": 2677,
      "case-variants:unit": 430,
      "trailing-space:admin2": 297,
    });
  });

  it("cleans back to exactly the rows it was made from", async () => {
    const cleaned = "wfp_food_prices_practice";
    expect(await one(`SELECT count(*) FROM ${cleaned}`)).toBe(2676);
    expect(await one(`SELECT count(*) FROM (SELECT * FROM ${cleaned} EXCEPT ALL SELECT * FROM reference)`)).toBe(0);
    expect(await one(`SELECT count(*) FROM (SELECT * FROM reference EXCEPT ALL SELECT * FROM ${cleaned})`)).toBe(0);
  });

  it("gives wrong answers raw, which is the point of the cleaning band", async () => {
    const raw = "wfp_food_prices_practice_raw";
    expect(await one(`SELECT count(*) FROM ${raw} WHERE unit = 'KG'`)).toBeLessThan(2676);
    expect(await one(`SELECT count(DISTINCT admin2) FROM ${raw}`)).toBeGreaterThan(await one("SELECT count(DISTINCT admin2) FROM reference"));
    expect(await one(`SELECT count(*) FROM ${raw}`)).toBe(2677);
  });
});
