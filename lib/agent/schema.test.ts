import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { startNodeEngine } from "../../test/node-duckdb";
import { MEANINGS_INSTRUCTIONS, NAMES_INSTRUCTIONS, PLAN_REPLY_SCHEMA, PlanReply, SYSTEM_INSTRUCTIONS } from "./schema";

const base = { understanding: "u", plan: ["one"], sql: "", tables: [], chart: null, clarify: null, unanswerable: null };
const clarify = { question: "Which kind?", options: ["Retail", "Wholesale"] };
const accepts = (reply: object) => PlanReply.safeParse(reply).success;

describe("what the model may return", () => {
  // The model leaves the plan empty when it asks, and refusing that showed an error instead of the question.
  it("accepts a question or a refusal without a plan", () => {
    expect(accepts({ ...base, plan: [], clarify })).toBe(true);
    expect(accepts({ ...base, plan: [], unanswerable: { missing: "rainfall", nearest: "n" } })).toBe(true);
  });

  it("still needs a plan with SQL, and exactly one kind of reply", () => {
    expect(accepts({ ...base, sql: "SELECT 1" })).toBe(true);
    expect(accepts({ ...base, sql: "SELECT 1", plan: [] })).toBe(false);
    expect(accepts({ ...base, sql: "SELECT 1", clarify })).toBe(false);
    expect(accepts(base)).toBe(false);
  });

  it("has the model decide whether to ask before it writes SQL", () => {
    const order: readonly string[] = PLAN_REPLY_SCHEMA.propertyOrdering;
    expect([...order].sort()).toEqual(Object.keys(PLAN_REPLY_SCHEMA.properties).sort());
    expect(order.indexOf("clarify")).toBeLessThan(order.indexOf("sql"));
  });
});

/**
 * The instructions travel with every question, so rule 3 covers them too: a value from the bundled data here
 * would reach the model, and would hand the evaluation its own answers. Their examples use other subjects.
 */
describe("the fixed instructions", () => {
  const values = new Set<string>();

  beforeAll(async () => {
    const files = {
      "practice.csv": readFileSync("public/datasets/wfp_food_prices_practice.csv", "utf8"),
      "population.csv": readFileSync("public/datasets/ph_population_2025.csv", "utf8"),
    };
    const engine = await startNodeEngine(files, [
      "INSTALL parquet",
      "LOAD parquet",
      "CREATE TABLE prices AS SELECT * FROM read_parquet('public/datasets/wfp_food_prices.parquet')",
      "CREATE TABLE practice AS SELECT * FROM read_csv('practice.csv')",
      "CREATE TABLE population AS SELECT * FROM read_csv('population.csv')",
    ]);
    for (const table of ["prices", "practice", "population"]) {
      const { rows: columns } = await engine.query(`DESCRIBE ${table}`);
      for (const [name, type] of columns) {
        if (type !== "VARCHAR") continue;
        const { rows } = await engine.query(`SELECT DISTINCT "${name}" FROM ${table}`);
        for (const [value] of rows) if (value !== null && /[a-z]/i.test(String(value))) values.add(String(value).trim());
      }
    }
  }, 60_000);

  it("name no value from the bundled data", () => {
    expect(values.size).toBeGreaterThan(200);
    const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const found = [...values].filter((value) =>
      new RegExp(`(?<![A-Za-z0-9])${escape(value)}(?![A-Za-z0-9])`).test(`${SYSTEM_INSTRUCTIONS}\n${MEANINGS_INSTRUCTIONS}\n${NAMES_INSTRUCTIONS}`),
    );
    expect(found).toEqual([]);
  });
});
