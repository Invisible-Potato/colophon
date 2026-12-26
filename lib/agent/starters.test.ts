import { describe, expect, it } from "vitest";
import type { ColumnMeta } from "../types";
import { confirmedSemantics, mergeSuggestions, NO_MEANINGS, unconfirmedColumns } from "./meanings";
import { buildStarters, withReading } from "./starters";

const column = (name: string, type: string, distinct: number | null = 5): ColumnMeta => ({
  name,
  type,
  missing: 0,
  distinct,
  sample: null,
});

const prices = [
  column("price_dt", "DATE"),
  column("district", "VARCHAR", 3),
  column("unit", "VARCHAR", 1),
  column("price", "DOUBLE"),
  column("stock", "BIGINT"),
];

describe("starter questions", () => {
  it("builds three to answer, one to clarify and one to refuse, from the columns alone", () => {
    expect(buildStarters(prices)).toEqual([
      { text: "Average price by district, all rows together", intent: "answer" },
      { text: "How did the average price change over price dt, all rows together?", intent: "answer" },
      { text: "What are the highest and lowest price in the whole table?", intent: "answer" },
      { text: "Which district is the biggest?", intent: "clarify" },
      { text: "Does the weather explain the changes in price?", intent: "unanswerable" },
    ]);
  });

  it("asks across both tables when a key is confirmed", () => {
    const starters = buildStarters(prices, { numeric: "population", key: "district" });
    expect(starters[2]).toEqual({ text: "Compare the average price with population for each district, all rows together", intent: "answer" });
  });

  it("does not group by a date that is still stored as text", () => {
    const raw = [column("price_dt", "VARCHAR", 8), column("district", "VARCHAR", 5), column("stock", "BIGINT")];
    expect(buildStarters(raw)[0].text).toBe("Average stock by district, all rows together");
  });

  it("does not use an id as the measure, nor a concept the table has", () => {
    const starters = buildStarters([column("order_id", "BIGINT"), column("weather", "VARCHAR"), column("amount", "DOUBLE")]);
    expect(starters[0].text).toBe("Average amount by weather, all rows together");
    expect(starters[4].text).toBe("Does rainfall explain the changes in amount?");
  });

  it("still offers five starters for a table with only text", () => {
    const starters = buildStarters([column("name", "VARCHAR")]);
    expect(starters).toHaveLength(5);
    expect(starters.map(({ intent }) => intent)).toEqual(["answer", "answer", "answer", "clarify", "unanswerable"]);
  });

  it("adds a chosen reading to the question", () => {
    expect(withReading("Which district is the biggest?", "By number of rows")).toBe(
      "Which district is the biggest? I mean: By number of rows.",
    );
  });
});

describe("meanings", () => {
  const columns = ["price", "unit", "district"];
  const meanings = {
    ...NO_MEANINGS,
    status: "ready" as const,
    columns: {
      price: { meaning: "Retail price", state: "confirmed" as const },
      unit: { meaning: "Unit of sale", state: "suggested" as const },
    },
  };

  it("sends only confirmed meanings", () => {
    expect(confirmedSemantics(meanings, columns)).toEqual({ price: "Retail price" });
  });

  it("lists columns still unconfirmed, but none before any suggestion exists", () => {
    expect(unconfirmedColumns(meanings, columns)).toEqual(["unit", "district"]);
    expect(unconfirmedColumns(NO_MEANINGS, columns)).toEqual([]);
  });

  it("never lets a suggestion overwrite a confirmed meaning, nor add an unknown column", () => {
    const merged = mergeSuggestions(
      meanings.columns,
      [
        { column: "price", meaning: "Something else" },
        { column: "district", meaning: "Administrative area" },
        { column: "invented", meaning: "Not a column" },
      ],
      columns,
    );
    expect(merged.price).toEqual({ meaning: "Retail price", state: "confirmed" });
    expect(merged.district).toEqual({ meaning: "Administrative area", state: "suggested" });
    expect(merged).not.toHaveProperty("invented");
  });
});
