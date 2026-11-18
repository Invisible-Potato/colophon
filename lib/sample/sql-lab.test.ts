import { describe, expect, it } from "vitest";
import { tokenizeSqlLine } from "./sql-lab";

describe("SQL display colouring", () => {
  it("keeps every character of the line", () => {
    const line = "where    commodity = 'Rice, select milled'";
    expect(tokenizeSqlLine(line).map((token) => token.text).join("")).toBe(line);
  });

  it("does not colour keywords inside strings", () => {
    const tokens = tokenizeSqlLine("where a = 'from b'");
    expect(tokens.filter((token) => token.kind === "keyword").map((token) => token.text)).toEqual(["where"]);
    expect(tokens.at(-1)).toEqual({ text: "'from b'", kind: "string" });
  });

  it("treats a comment line as one token", () => {
    expect(tokenizeSqlLine("-- select everything")).toEqual([{ text: "-- select everything", kind: "comment" }]);
  });
});
