import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { startNodeEngine } from "../../test/node-duckdb";
import type { DuckEngine } from "../duck/client";
import { describeTable } from "../duck/load";
import type { ColumnMeta } from "../types";
import {
  buildMeaningsPayload,
  buildNamesPayload,
  buildPlanPayload,
  buildRepairPayload,
  payloadType,
  redactEngineError,
  valuesInBody,
  type PayloadContext,
} from "./payload";
import { AskRequest } from "./schema";

// Rule 3, the project's central claim: no row value ever enters a model request.
const csv = readFileSync("test/fixtures/dirty-prices.csv", "utf8");
const people = readFileSync("test/fixtures/district-population.csv", "utf8");

let engine: DuckEngine;
let columns: { name: string; type: string }[];
let peopleColumns: { name: string; type: string }[];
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

const one = (name: string, cols: readonly { name: string; type: string }[]): PayloadContext => ({
  tables: [{ name, columns: cols }],
  join: null,
  semantics: {},
});

beforeAll(async () => {
  engine = await startNodeEngine({ "dirty.csv": csv, "people.csv": people }, [
    "CREATE TABLE prices AS SELECT * FROM read_csv('dirty.csv')",
    "CREATE TABLE enums AS SELECT CAST(unit AS ENUM('KG', 'kg', 'Kg')) AS unit FROM prices",
    "CREATE TABLE people AS SELECT * FROM read_csv('people.csv')",
  ]);
  columns = await describeTable(engine, "prices");
  peopleColumns = await describeTable(engine, "people");
  values = [
    ...(await distinctValues("prices", columns.map(({ name }) => name))),
    ...(await distinctValues("people", peopleColumns.map(({ name }) => name))),
  ];
}, 60_000);

describe("the plan payload", () => {
  it("never includes a row value", () => {
    const json = buildPlanPayload("which district rose fastest?", one("prices", columns));
    expect(values.length).toBeGreaterThan(20);
    expectNoValue(json);
  });

  it("never includes a row value with two tables and a join key", () => {
    const json = buildPlanPayload("price per person by district?", {
      tables: [
        { name: "prices", columns },
        { name: "people", columns: peopleColumns },
      ],
      join: { left_table: "prices", left_column: "district", right_table: "people", right_column: "province" },
      semantics: { price: "Retail price per kilo" },
    });
    expectNoValue(json);
    const body = AskRequest.parse(JSON.parse(json));
    expect(body.purpose === "plan" && body.tables.map(({ table }) => table)).toEqual(["prices", "people"]);
  });

  it("does not read the sample values the profile carries", () => {
    const profiled: ColumnMeta[] = columns.map(({ name, type }) => ({
      name,
      type,
      missing: 0,
      distinct: 1,
      sample: "Davao",
    }));
    expect(buildPlanPayload("which unit?", one("prices", profiled))).not.toContain("Davao");
  });

  it("sends names, types and the question, and declares zero rows", () => {
    const body = JSON.parse(buildPlanPayload("  Average price by unit  ", one("prices", columns)));
    expect(body).toEqual({
      purpose: "plan",
      question: "Average price by unit",
      tables: [{ table: "prices", schema: columns.map(({ name, type }) => ({ column: name, type })) }],
      join: null,
      semantics: {},
      rows_included: 0,
    });
    expect(AskRequest.safeParse(body).success).toBe(true);
  });

  it("keeps the values out of an ENUM type", async () => {
    const enumColumns = await describeTable(engine, "enums");
    expect(enumColumns[0].type).toContain("'KG'");
    const json = buildPlanPayload("units?", one("enums", enumColumns));
    expect(json).toContain('"type": "ENUM"');
    expect(json).not.toContain("KG");
    expect(payloadType("DECIMAL(18,3)")).toBe("DECIMAL(18,3)");
  });
});

describe("the meanings payload", () => {
  it("sends one table's names and types and nothing else", () => {
    const json = buildMeaningsPayload({ name: "prices", columns });
    expectNoValue(json);
    expect(JSON.parse(json)).toEqual({
      purpose: "meanings",
      tables: [{ table: "prices", schema: columns.map(({ name, type }) => ({ column: name, type })) }],
      rows_included: 0,
    });
    expect(AskRequest.safeParse(JSON.parse(json)).success).toBe(true);
  });
});

describe("the other-names payload", () => {
  const searched = [{ table: "prices", column: "district", text: ["Lungsod ng Maynila"] }];

  it("sends the question, the columns and what was searched for, and never a row value", () => {
    // A hint also holds the names found in the data. They must not come along.
    const hint = { ...searched[0], names: ["Manila", "Davao"], searched: ["x"] };
    const json = buildNamesPayload("how many rows?", one("prices", columns), [hint]);
    expectNoValue(json);
    expect(JSON.parse(json)).toEqual({ ...JSON.parse(buildPlanPayload("how many rows?", one("prices", columns))), purpose: "names", looked_for: searched });
    expect(AskRequest.safeParse(JSON.parse(json)).success).toBe(true);
  });

  it("is refused with a name or rows added", () => {
    const body = JSON.parse(buildNamesPayload("q", one("prices", columns), searched));
    expect(AskRequest.safeParse({ ...body, looked_for: [{ ...body.looked_for[0], names: ["Manila"] }] }).success).toBe(false);
    expect(AskRequest.safeParse({ ...body, looked_for: [] }).success).toBe(false);
    expect(AskRequest.safeParse({ ...body, rows: [] }).success).toBe(false);
  });

  it("is not taken for a leak when an empty answer repeats what was searched for", () => {
    const json = buildNamesPayload("q", one("prices", columns), searched);
    expect(valuesInBody(json, ["Lungsod ng Maynila"], ["Lungsod ng Maynila"])).toEqual([]);
    expect(valuesInBody(json, ["Lungsod ng Maynila"])).toEqual(["Lungsod ng Maynila"]);
  });
});

describe("the repair payload", () => {
  it.each([
    'SELECT CAST("district" AS INTEGER) AS d FROM prices',
    'SELECT CAST("price" AS DOUBLE) FROM prices',
    'SELECT CAST("price_dt" AS DATE) FROM prices',
    'SELECT CAST("stock" AS UTINYINT) FROM prices',
    "SELECT \"region_name\" FROM prices",
    'SELECT * FROM prices JOIN people ON CAST(prices."district" AS INTEGER) = people."population"',
  ])("never includes a row value, even from the engine error of: %s", async (sql) => {
    const error = await engineError(sql);
    const json = buildRepairPayload("which district rose fastest?", one("prices", columns), { sql, error, attempt: 1 });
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
  const valid = () => JSON.parse(buildPlanPayload("q", one("prices", columns)));

  it("refuses a body that carries rows", () => {
    expect(AskRequest.safeParse({ ...valid(), rows: [["Manila", 48.2]] }).success).toBe(false);
    expect(AskRequest.safeParse({ ...valid(), rows_included: 5 }).success).toBe(false);
  });

  it("refuses unknown purposes, empty questions and three tables", () => {
    expect(AskRequest.safeParse({ ...valid(), purpose: "explain" }).success).toBe(false);
    expect(AskRequest.safeParse({ ...valid(), question: "   " }).success).toBe(false);
    const body = valid();
    expect(AskRequest.safeParse({ ...body, tables: [...body.tables, ...body.tables, ...body.tables] }).success).toBe(false);
  });

  it("refuses extra fields inside the schema or the join", () => {
    const body = valid();
    body.tables[0].schema[0].sample = "Manila";
    expect(AskRequest.safeParse(body).success).toBe(false);
    const join = { left_table: "a", left_column: "b", right_table: "c", right_column: "d", values: ["Manila"] };
    expect(AskRequest.safeParse({ ...valid(), join }).success).toBe(false);
  });

  it("refuses a meanings request with a question or rows", () => {
    const meanings = JSON.parse(buildMeaningsPayload({ name: "prices", columns }));
    expect(AskRequest.safeParse({ ...meanings, question: "q" }).success).toBe(false);
    expect(AskRequest.safeParse({ ...meanings, rows: [] }).success).toBe(false);
  });
});
