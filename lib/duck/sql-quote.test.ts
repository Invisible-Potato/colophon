import { describe, expect, it } from "vitest";
import { quoteIdentifier, quoteStringLiteral } from "./sql-quote";

describe("SQL quoting", () => {
  it("doubles quotes in values", () => {
    expect(quoteStringLiteral("x' OR '1'='1")).toBe("'x'' OR ''1''=''1'");
  });

  it("doubles quotes in names", () => {
    expect(quoteIdentifier('a"; DROP TABLE t; --')).toBe('"a""; DROP TABLE t; --"');
  });

  it("refuses NUL characters and empty names", () => {
    expect(() => quoteStringLiteral("a\0b")).toThrow();
    expect(() => quoteIdentifier("a\0b")).toThrow();
    expect(() => quoteIdentifier("")).toThrow();
  });
});
