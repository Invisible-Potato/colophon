import { describe, expect, it } from "vitest";
import { pivotCell, pivotColumnTotal, pivotGrandTotal, pivotRowTotal } from "./pivot";

describe("sample pivot arithmetic", () => {
  it("formats each aggregate", () => {
    expect(pivotCell("avg", 0, 2)).toBe("₱61.20");
    expect(pivotCell("count", 0, 2)).toBe("1,284");
    expect(pivotCell("sum", 0, 2)).toBe("₱78,581");
  });

  it("totals rows, columns and the whole table", () => {
    expect(pivotRowTotal("count", 0)).toBe("4,814");
    expect(pivotColumnTotal("count", 0)).toBe("4,748");
    expect(pivotGrandTotal("count")).toBe("20,060");
    expect(pivotRowTotal("avg", 0)).toBe("₱56.57");
  });
});
