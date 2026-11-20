import { describe, expect, it } from "vitest";
import { detectFormat, profileSql, readProfile, tableNameFromFile } from "./load";

describe("file names", () => {
  it.each([
    ["Food Prices 2025.csv", "food_prices_2025"],
    ["2025-data.parquet", "t_2025_data"],
    ["???.csv", "dataset"],
    ['bad"; DROP TABLE x;.csv', "bad_drop_table_x"],
  ])("turns %s into %s", (file, table) => {
    expect(tableNameFromFile(file)).toBe(table);
  });

  it("recognises supported formats only", () => {
    expect(detectFormat("a.PARQUET")).toBe("parquet");
    expect(detectFormat("a.tsv")).toBe("tsv");
    expect(detectFormat("a.jsonl")).toBe("json");
    expect(detectFormat("a.xlsx")).toBeNull();
  });
});

describe("profiling", () => {
  const columns = [{ name: 'odd"name', type: "VARCHAR" }, { name: "price", type: "DOUBLE" }];

  it("quotes hostile column names", () => {
    expect(profileSql("prices", columns)).toContain('count("odd""name")');
  });

  it("reads gaps, distinct counts and samples", () => {
    const profile = readProfile(
      { status: "ok", result: { columns: [], rows: [[4, 3, 2, "x", null, null, 4, 4, 1.5, null, null]] } },
      columns,
    );
    expect(profile.rows).toBe(4);
    expect(profile.columns[0]).toMatchObject({ missing: 0.25, distinct: 2, sample: "x", min: null });
    expect(profile.columns[1]).toMatchObject({ missing: 0, sample: "1.5" });
  });

  it("asks for a date range only on date columns", () => {
    const sql = profileSql("prices", [...columns, { name: "day", type: "DATE" }]);
    expect(sql).toContain('CAST(min("day") AS VARCHAR) AS c2_min');
    expect(sql).toContain("NULL AS c0_min");
    const profile = readProfile(
      {
        status: "ok",
        result: { columns: [], rows: [[2, 2, 2, "x", null, null, 2, 2, 1, null, null, 2, 2, "2023-01-01", "2023-01-01", "2023-02-01"]] },
      },
      [...columns, { name: "day", type: "DATE" }],
    );
    expect(profile.columns[2]).toMatchObject({ min: "2023-01-01", max: "2023-02-01" });
  });

  it("never reports more distinct values than filled cells", () => {
    const profile = readProfile(
      { status: "ok", result: { columns: [], rows: [[240, 240, 263, "x", null, null, 200, 210, 1.5, null, null]] } },
      columns,
    );
    expect(profile.columns[0]?.distinct).toBe(240);
    expect(profile.columns[1]?.distinct).toBe(200);
  });

  it("keeps columns when the profile query does not finish", () => {
    const profile = readProfile({ status: "timed-out", sql: "" }, columns);
    expect(profile.rows).toBeNull();
    expect(profile.columns[1]).toMatchObject({ name: "price", missing: null });
  });
});
