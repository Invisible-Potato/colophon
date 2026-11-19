import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { startNodeEngine } from "../../test/node-duckdb";
import { createSqlClient, type DuckEngine } from "../duck/client";
import { describeTable } from "../duck/load";
import type { Fix } from "../types";
import { buildCleanViewSql, type SourceColumn } from "./apply";
import { describeFix, detectDefects } from "./detect";

const HOSTILE = 'odd"; DROP TABLE prices_raw; --';
const csv = readFileSync("test/fixtures/dirty-prices.csv", "utf8");
const hostileCsv = `"${HOSTILE.replaceAll('"', '""')}",amount\n"east ",1\nwest,2\n" north",3\n`;

let engine: DuckEngine;
let columns: SourceColumn[];
let fixes: Fix[];

const scan = async (raw: string, cols: readonly SourceColumn[]) =>
  detectDefects(createSqlClient(engine, () => [raw]).runGuarded, raw, cols);

const applyAll = (items: readonly Fix[]) => items.map((fix) => ({ ...fix, state: "applied" as const }));
const fixFor = (id: string) => {
  const fix = fixes.find((item) => item.id === id);
  if (!fix) throw new Error(`No fix ${id}`);
  return fix;
};
const rebuild = (items: readonly Fix[]) => engine.query(buildCleanViewSql("prices", columns, items));
const one = async (sql: string) => (await engine.query(sql)).rows[0];

beforeAll(async () => {
  engine = await startNodeEngine({ "dirty.csv": csv, "hostile.csv": hostileCsv }, [
    "CREATE TABLE prices_raw AS SELECT * FROM read_csv('dirty.csv')",
    "CREATE TABLE odd_raw AS SELECT * FROM read_csv('hostile.csv')",
    `CREATE TABLE clean_raw AS SELECT * FROM (VALUES ('01234', 'a', 1), ('00501', 'b', 2), ('10001', 'c', 3)) t(zip, code, n)`,
    `CREATE TABLE slashes_raw AS SELECT * FROM (VALUES ('2023-01-02'), ('03/04/2023'), ('05/06/2023')) t(d)`,
    `CREATE TABLE commas_raw AS SELECT * FROM (VALUES ('1,5'), ('2,5'), ('3.5')) t(v)`,
  ]);
  columns = await describeTable(engine, "prices_raw");
  ({ fixes } = await scan("prices_raw", columns));
}, 60_000);

describe("detecting defects", () => {
  it("finds each defect in the fixture, with counts", () => {
    expect(Object.fromEntries(fixes.map((fix) => [fix.id, fix.affected]))).toEqual({
      "date-format:price_dt": 3,
      "totals-row:*": 1,
      "numeric-as-text:price": 7,
      "null-sentinel:price": 2,
      "null-sentinel:stock": 2,
      "case-variants:unit": 3,
      "trailing-space:district": 2,
    });
  });

  it("shows real values as evidence for every defect", () => {
    expect(fixFor("date-format:price_dt").evidence).toBe(
      '15/04/2023 beside 2023-04-15 · 1 other value such as "TOTAL" would become empty',
    );
    expect(fixFor("totals-row:*").evidence).toContain('"TOTAL"');
    expect(fixFor("totals-row:*").evidence).toContain("1,453");
    expect(fixFor("numeric-as-text:price").evidence).toContain('"1,204.50"');
    expect(fixFor("null-sentinel:price").evidence).toContain('"NA"');
    expect(fixFor("null-sentinel:stock").evidence).toContain("-999");
    expect(fixFor("case-variants:unit").evidence).toBe("KG 5 · kg 2 · Kg 1");
    expect(fixFor("trailing-space:district").evidence).toContain('"Cebu "');
    for (const fix of fixes) {
      expect(fix.evidence).not.toBe("");
      expect(describeFix(fix).problem).not.toBe("");
    }
  });

  it("reports the raw row count and nothing unchecked", async () => {
    const detection = await scan("prices_raw", columns);
    expect(detection.rawRows).toBe(9);
    expect(detection.unchecked).toEqual([]);
  });

  it("leaves identifiers with leading zeros as text", async () => {
    const detection = await scan("clean_raw", await describeTable(engine, "clean_raw"));
    expect(detection.fixes).toEqual([]);
  });

  it("will not guess between day-first and month-first", async () => {
    const detection = await scan("slashes_raw", await describeTable(engine, "slashes_raw"));
    expect(detection.fixes).toEqual([]);
  });

  it("does not read a decimal comma as thousands", async () => {
    const detection = await scan("commas_raw", await describeTable(engine, "commas_raw"));
    expect(detection.fixes.filter((fix) => fix.defect === "numeric-as-text")).toEqual([]);
  });

  it("says which column it could not check", async () => {
    const detection = await detectDefects(
      async (sql) => ({ status: "failed", error: "no", sql }),
      "prices_raw",
      columns,
    );
    expect(detection.fixes).toEqual([]);
    expect(detection.unchecked).toEqual(expect.arrayContaining(["price_dt", "district", "stock"]));
  });

  it("stops after a check times out and says what was skipped", async () => {
    const seen: string[] = [];
    const detection = await detectDefects(
      async (sql) => {
        seen.push(sql);
        return { status: "timed-out", sql };
      },
      "prices_raw",
      columns,
    );
    expect(seen).toHaveLength(1);
    expect(detection.unchecked).toEqual(["row count"]);
  });
});

describe("the cleaned view", () => {
  it("applies every fix without touching the raw table", async () => {
    await rebuild(applyAll(fixes));
    expect(await one(`SELECT count(*), round(sum(price), 2), count(price), count(DISTINCT unit), count(stock) FROM prices`))
      .toEqual([8, 1453.45, 6, 1, 6]);
    // 15/04/2023 and 2023-04-15 are the same day once both are parsed.
    expect(await one(`SELECT count(price_dt), count(DISTINCT price_dt), min(price_dt) FROM prices`))
      .toEqual([8, 5, "2023-04-15"]);
    expect(await one(`SELECT count(DISTINCT district) FROM prices`)).toEqual([3]);
    expect((await describeTable(engine, "prices")).map(({ name, type }) => [name, type])).toEqual([
      ["price_dt", "DATE"],
      ["district", "VARCHAR"],
      ["unit", "VARCHAR"],
      ["price", "DOUBLE"],
      ["stock", "BIGINT"],
    ]);
    expect(await one(`SELECT count(*), count(DISTINCT unit) FROM prices_raw`)).toEqual([9, 3]);
  });

  it("undoes one fix and leaves the others", async () => {
    const undone = applyAll(fixes).map((fix) =>
      fix.id === "totals-row:*" ? { ...fix, state: "undone" as const } : fix,
    );
    await rebuild(undone);
    expect(await one("SELECT count(*), count(DISTINCT unit) FROM prices")).toEqual([9, 1]);
  });

  it("returns to the raw values when every fix is undone", async () => {
    await rebuild(fixes);
    expect(await one("SELECT count(*), count(DISTINCT unit), count(DISTINCT district) FROM prices")).toEqual([9, 3, 5]);
    expect((await describeTable(engine, "prices")).find(({ name }) => name === "price")?.type).toBe("VARCHAR");
  });

  it("never runs the SQL text stored on a fix", async () => {
    const tampered = applyAll(fixes).map((fix) => ({ ...fix, sql: "1); DROP TABLE prices_raw; --" }));
    expect(buildCleanViewSql("prices", columns, tampered)).not.toContain("DROP");
  });

  it.each<[string, Partial<Fix>]>([
    ["an unknown column", { id: "x", column: 'nope" --', defect: "trailing-space" }],
    ["a date format outside the list", { id: "x", column: "price_dt", defect: "date-format", params: { formats: ["%Y'); DROP"] } }],
    ["an unknown key column", { id: "x", column: "*", defect: "totals-row", params: { keyColumns: ['x" OR 1=1 --'] } }],
    ["a text fix on a number column", { id: "x", column: "stock", defect: "trailing-space" }],
  ])("refuses %s", (_name, change) => {
    const fix: Fix = { ...fixes[0], ...change, state: "applied" };
    expect(() => buildCleanViewSql("prices", columns, [fix])).toThrow("does not match this table");
  });

  it("handles a hostile column name as data", async () => {
    const oddColumns = await describeTable(engine, "odd_raw");
    const detection = await scan("odd_raw", oddColumns);
    expect(detection.fixes.map((fix) => fix.id)).toEqual([`trailing-space:${HOSTILE}`]);
    await engine.query(buildCleanViewSql("odd", oddColumns, applyAll(detection.fixes)));
    expect((await engine.query("SELECT * FROM odd ORDER BY amount")).rows.map(([value]) => value)).toEqual([
      "east",
      "west",
      "north",
    ]);
    expect(await one("SELECT count(*) FROM prices_raw")).toEqual([9]);
  });
});
