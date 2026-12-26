import { describe, expect, it } from "vitest";
import { buildChartSpec, barsFrom, chartConfig, foldSeries, MAX_SERIES } from "../chart";
import type { Fix, ResultTable } from "../types";
import { hashResult } from "./analysis";
import { writeAnswer } from "./answer";
import { runChecks, tally, worstKind } from "./checks";

const table = (columns: [string, string][], rows: unknown[][]): ResultTable => ({
  columns: columns.map(([name, type]) => ({ name, type })),
  rows,
});

const byDistrict = table(
  [
    ["district", "Utf8"],
    ["mean_price", "Float64"],
  ],
  [
    ["Manila", 50.15],
    ["Cebu", 1204.5],
    ["Davao", 51],
  ],
);

describe("the written answer", () => {
  it("names the highest and lowest, and every figure points at its row", () => {
    const answer = writeAnswer(byDistrict);
    expect(answer.text).toBe("Highest mean_price: Cebu at 1,204.5. Lowest: Manila at 50.15.");
    expect(answer.parts.filter((part) => typeof part !== "string")).toEqual([
      { figure: "1,204.5", row: 1 },
      { figure: "50.15", row: 0 },
    ]);
    expect(answer.detail).toBe("3 rows. Written in this tab from the result. Nothing was sent to write it.");
  });

  it("reads a date series as a change from first to last", () => {
    const series = table(
      [
        ["month", "Date32<DAY>"],
        ["price", "Float64"],
      ],
      [
        ["2025-01-01", 48.2],
        ["2025-02-01", 50],
        ["2025-03-01", 64.6],
      ],
    );
    expect(writeAnswer(series).text).toBe("price went from 48.2 on 2025-01-01 to 64.6 on 2025-03-01, up 34.0%.");
  });

  const yearly = (rows: unknown[][], name = "year") => table([[name, "Int64"], ["avg_price", "Float64"]], rows);

  it("reads one row a year as a change, and never measures the year", () => {
    const rows = [[2024, 100], [2025, 90], [2026, 125]];
    expect(writeAnswer(yearly(rows)).text).toBe("avg_price went from 100 in 2024 to 125 in 2026, up 25.0%.");
    expect(writeAnswer(yearly(rows, "date_part('year', date)")).text).toContain("avg_price went from 100 in 2024");
    expect(writeAnswer(yearly([[2026, 125], [2024, 100], [2025, 90]])).text).toBe("Highest avg_price: 2026 at 125. Lowest: 2025 at 90.");
  });

  it("names a row by its year and month together", () => {
    const monthly = table([["year", "Int64"], ["month", "Int64"], ["n", "Int64"]], [[2025, 12, 40], [2026, 1, 1500]]);
    expect(writeAnswer(monthly).text).toBe("Highest n: year 2026, month 1 at 1,500. Lowest: year 2025, month 12 at 40.");
  });

  it("writes a year without a thousands comma", () => {
    expect(writeAnswer(yearly([[2026, 1204.5]])).text).toBe("year: 2026; avg_price: 1,204.5.");
    expect(writeAnswer(table([["year", "Int64"]], [[2024], [2025]])).text).toBe("2024, 2025.");
  });

  it("still measures a number that only sounds like a calendar part", () => {
    const counts = table([["unit", "Utf8"], ["count_per_month", "Int64"]], [["KG", 4], ["L", 9]]);
    expect(writeAnswer(counts).text).toBe("Highest count_per_month: L at 9. Lowest: KG at 4.");
    const days = table([["unit", "Utf8"], ["day", "Int64"]], [["KG", 400], ["L", 9]]);
    expect(writeAnswer(days).text).toBe("Highest day: KG at 400. Lowest: L at 9.");
  });

  it("states a single row as it is", () => {
    const one = table(
      [
        ["n", "Int64"],
        ["unit", "Utf8"],
      ],
      [[9, "KG"]],
    );
    expect(writeAnswer(one).text).toBe("n: 9; unit: KG.");
  });

  it("says when nothing matched", () => {
    expect(writeAnswer(table([["n", "Int64"]], [])).text).toBe("No rows matched the query.");
  });

  it("lists values when there is nothing to measure", () => {
    const names = table([["district", "Utf8"]], [["A"], ["B"], ["C"], ["D"], ["E"]]);
    expect(writeAnswer(names).text).toBe("A, B, C and 2 more.");
  });

  it("does not crown a winner when every value is equal", () => {
    const flat = table(
      [
        ["unit", "Utf8"],
        ["n", "Int64"],
      ],
      [
        ["KG", 4],
        ["L", 4],
      ],
    );
    expect(writeAnswer(flat).text).toBe("n is 4 in every row.");
  });
});

describe("the checks", () => {
  const profile = [
    { name: "district", type: "VARCHAR", missing: 0, distinct: 3, sample: null, min: null, max: null },
    { name: "price_dt", type: "DATE", missing: 0, distinct: 5, sample: null, min: "2023-04-15", max: "2023-04-19" },
  ];
  const context = { question: "Which district has the highest price?", sql: 'SELECT "district" FROM t', profile, fixes: [] };

  it("passes a sound result", () => {
    const checks = runChecks(byDistrict, context);
    expect(checks.map(({ label }) => label)).toEqual([
      "Result is non-empty",
      "No column is entirely empty",
      "Group count is plausible",
      "Several rows to compare",
    ]);
    expect(worstKind(checks)).toBe("good");
    expect(tally(checks)).toEqual({ passed: 4, caveats: 0 });
  });

  it("flags an empty result, an empty column and a lone row for a comparison", () => {
    expect(runChecks(table([["n", "Int64"]], []), context)[0]).toMatchObject({ kind: "serious", label: "Result is empty" });
    const blank = table(
      [
        ["district", "Utf8"],
        ["x", "Float64"],
      ],
      [["A", null]],
    );
    const labels = runChecks(blank, context).filter(({ kind }) => kind !== "good").map(({ label }) => label);
    expect(labels).toEqual(["A column is entirely empty", "One row for a comparison"]);
  });

  it("flags dates outside the data and more groups than the data has", () => {
    const wide = table(
      [
        ["district", "Utf8"],
        ["day", "Date32<DAY>"],
      ],
      [
        ["A", "2023-04-16"],
        ["B", "2024-01-01"],
        ["C", "2023-04-16"],
        ["D", "2023-04-16"],
        ["E", "2023-04-16"],
        ["F", "2023-04-16"],
      ],
    );
    const caveats = runChecks(wide, context).filter(({ kind }) => kind !== "good");
    expect(caveats.map(({ label }) => label)).toEqual(["Dates outside the data", "More groups than the data has"]);
  });

  it("warns about an open defect in a column the query reads", () => {
    const fix = (column: string, state: Fix["state"], defect: Fix["defect"] = "case-variants"): Fix => ({
      id: `${defect}:${column}`,
      column,
      defect,
      evidence: "KG 5 · kg 2",
      affected: 2,
      state,
      sql: "",
    });
    const checks = runChecks(byDistrict, {
      ...context,
      sql: 'SELECT "unit", sum(price) FROM t GROUP BY 1',
      fixes: [fix("unit", "undone"), fix("district", "left"), fix("price", "applied"), fix("*", "undone", "totals-row")],
    });
    const caveats = checks.filter(({ kind }) => kind === "warning").map(({ label }) => label);
    expect(caveats).toEqual(["Open defect in unit", "Open defect in all rows"]);
  });
});

describe("the chart", () => {
  const suggestion = { mark: "bar" as const, x: "district", y: "mean_price", rationale: "compare districts" };

  it("builds a spec from the result, or nothing when the columns do not fit", () => {
    const spec = buildChartSpec(suggestion, byDistrict, "q");
    expect(spec).toMatchObject({ mark: { type: "bar" }, encoding: { x: { field: "district" }, y: { field: "mean_price" } } });
    expect(buildChartSpec({ ...suggestion, y: "district" }, byDistrict, "q")).toBeNull();
    expect(buildChartSpec({ ...suggestion, x: "nope" }, byDistrict, "q")).toBeNull();
    expect(buildChartSpec(null, byDistrict, "q")).toBeNull();
  });

  it("labels a year axis with whole years and no commas", () => {
    const years = table([["year", "Int64"], ["price", "Float64"]], [[2025, 90], [2026, 125]]);
    const line = { mark: "line" as const, x: "year", y: "price", rationale: "trend" };
    expect(buildChartSpec(line, years, "q")).toMatchObject({ encoding: { x: { axis: { format: "d", tickMinStep: 1 } } } });
    expect(buildChartSpec(suggestion, byDistrict, "q")).not.toHaveProperty("encoding.x.axis");
  });

  it("gives the board's bar list each bar's row and share of the largest", () => {
    const spec = buildChartSpec(suggestion, byDistrict, "q");
    expect(spec && barsFrom(spec).map(({ row, percent }) => [row, percent])).toEqual([
      [0, 4],
      [1, 100],
      [2, 4],
    ]);
  });

  it("never draws more than four series", () => {
    const rows = ["A", "B", "C", "D", "E", "F"].flatMap((name, index) => [
      { month: "2025-01", price: 10 * (index + 1), district: name },
      { month: "2025-02", price: 12 * (index + 1), district: name },
    ]);
    const folded = foldSeries(rows, "month", "price", "district");
    const names = new Set(folded.map((row) => row.district));
    expect(names.size).toBe(MAX_SERIES);
    expect(names).toContain("Other (mean of 3)");
    expect(names).toContain("F");
    expect(folded.find((row) => row.district === "Other (mean of 3)" && row.month === "2025-01")?.price).toBe(20);
  });

  it("takes its colours from the tokens for the theme in use", () => {
    expect(chartConfig("dark").range.category).toHaveLength(MAX_SERIES);
    expect(chartConfig("light").mark.color).not.toBe(chartConfig("dark").mark.color);
  });
});

describe("the record", () => {
  it("hashes a result without regard to row order", async () => {
    const reversed = { ...byDistrict, rows: [...byDistrict.rows].reverse() };
    expect(await hashResult(byDistrict)).toBe(await hashResult(reversed));
    expect(await hashResult(byDistrict)).toMatch(/^[0-9a-f]{64}$/);
    const changed = { ...byDistrict, rows: [["Manila", 50.16], ...byDistrict.rows.slice(1)] };
    expect(await hashResult(changed)).not.toBe(await hashResult(byDistrict));
  });
});
