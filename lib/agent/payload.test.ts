import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { startNodeEngine } from "../../test/node-duckdb";
import type { DuckEngine } from "../duck/client";
import { describeTable } from "../duck/load";
import type { ColumnMeta } from "../types";
import { buildPlanPayload, buildRepairPayload, payloadType, redactEngineError } from "./payload";
import { AskRequest } from "./schema";

// Rule 3, the project's central claim: no row value ever enters a model request.
const csv = readFileSync("test/fixtures/dirty-prices.csv", "utf8");

let engine: DuckEngine;
let columns: { name: string; type: string }[];
let values: string[];

/** Every distinct cell in the file, as text, not a sample. */
async function distinctValues(table: string, names: readonly string[]) {
  const seen = new Set<string>();
  for (const name of names) {
    const { rows } = await engine.query(`SELECT DISTINCT CAST("${name.replaceAll('"', '""')}" AS VARCHAR) FROM ${table}`);
    for (const [value] of rows) if (value !== null && String(value).trim() !== "") seen.add(String(value).trim());
  }
  return [...seen];
}

const expectNoValue = (json: string) => {
  for (const value of values) expect(json, `payload contains the row value ${JSON.stringify(value)}`).not.toContain(value);
};

/** Errors the real engine gives for SQL a model might write against this table. */
async function engineError(sql: string) {
  try {
    await engine.query(sql);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error(`Expected this SQL to fail: ${sql}`);
}

beforeAll(async () => {
  engine = await startNodeEngine({ "dirty.csv": csv }, [
    "CREATE TABLE prices AS SELECT * FROM read_csv('dirty.csv')",
    "CREATE TABLE enums AS SELECT CAST(unit AS ENUM('KG', 'kg', 'Kg')) AS unit FROM prices",
  ]);
  columns = await describeTable(engine, "prices");
  values = await distinctValues("prices", columns.map(({ name }) => name));
}, 60_000);

describe("the plan payload", () => {
  it("never includes a row value", () => {
    const json = buildPlanPayload("which district rose fastest?", "prices", columns);
    expect(values.length).toBeGreaterThan(20);
    expectNoValue(json);
  });

  it("does not read the sample values the profile carries", () => {
    const profiled: ColumnMeta[] = columns.map(({ name, type }) => ({
      name,
      type,
      missing: 0,
      distinct: 1,
      sample: "Davao",
    }));
    expect(buildPlanPayload("which unit?", "prices", profiled)).not.toContain("Davao");
  });

  it("sends names, types and the question, and declares zero rows", () => {
    const body = JSON.parse(buildPlanPayload("  Average price by unit  ", "prices", columns));
    expect(body).toEqual({
      purpose: "plan",
      question: "Average price by unit",
      table: "prices",
      schema: columns.map(({ name, type }) => ({ column: name, type })),
      semantics: {},
      rows_included: 0,
    });
    expect(AskRequest.safeParse(body).success).toBe(true);
  });

  it("keeps the values out of an ENUM type", async () => {
    const enumColumns = await describeTable(engine, "enums");
    expect(enumColumns[0].type).toContain("'KG'");
    const json = buildPlanPayload("units?", "enums", enumColumns);
    expect(json).toContain('"type": "ENUM"');
    expect(json).not.toContain("KG");
    expect(payloadType("DECIMAL(18,3)")).toBe("DECIMAL(18,3)");
  });
});

describe("the repair payload", () => {
  it.each([
    'SELECT CAST("district" AS INTEGER) AS d FROM prices',
    'SELECT CAST("price" AS DOUBLE) FROM prices',
    'SELECT CAST("price_dt" AS DATE) FROM prices',
    'SELECT CAST("stock" AS UTINYINT) FROM prices',
    "SELECT \"region_name\" FROM prices",
  ])("never includes a row value, even from the engine error of: %s", async (sql) => {
    const error = await engineError(sql);
    const json = buildRepairPayload("which district rose fastest?", "prices", columns, { sql, error, attempt: 1 });
    expectNoValue(json);
    const body = AskRequest.parse(JSON.parse(json));
    expect(body.purpose).toBe("repair");
  });

  it("keeps the parts of an error a repair needs", () => {
    const sql = 'SELECT "region_name" FROM prices';
    const error = 'Binder Error: Referenced column "region_name" not found in FROM clause!\nCandidate bindings: "district"\n\nLINE 1: SELECT "region_name" FROM prices';
    expect(redactEngineError(error, sql, ["prices", "district"])).toBe(error);
  });

  it("hides quoted values and numbers the SQL did not contain", () => {
    expect(
      redactEngineError("Conversion Error: Could not convert string 'Manila' to INT32 at row 4", "SELECT 1", []),
    ).toBe("Conversion Error: Could not convert string '…' to INT32 at row …");
  });
});

describe("what the route accepts", () => {
  const valid = () => JSON.parse(buildPlanPayload("q", "prices", columns));

  it("refuses a body that carries rows", () => {
    expect(AskRequest.safeParse({ ...valid(), rows: [["Manila", 48.2]] }).success).toBe(false);
    expect(AskRequest.safeParse({ ...valid(), rows_included: 5 }).success).toBe(false);
  });

  it("refuses unknown purposes and empty questions", () => {
    expect(AskRequest.safeParse({ ...valid(), purpose: "explain" }).success).toBe(false);
    expect(AskRequest.safeParse({ ...valid(), question: "   " }).success).toBe(false);
  });

  it("refuses extra fields inside the schema", () => {
    const body = valid();
    body.schema[0].sample = "Manila";
    expect(AskRequest.safeParse(body).success).toBe(false);
  });
});
