import { describe, expect, it } from "vitest";
import { columnRoles } from "./columns";
import type { ColumnMeta } from "./types";

const column = (name: string, type: string, distinct: number | null = null): ColumnMeta => ({
  name,
  type,
  missing: 0,
  distinct,
  sample: null,
  min: null,
  max: null,
});

describe("column roles", () => {
  // The bundled WFP file, in its own column order: coordinates and ids come before the price.
  const wfp = [
    column("date", "DATE"),
    column("admin1", "VARCHAR", 17),
    column("admin2", "VARCHAR", 79),
    column("market", "VARCHAR", 108),
    column("market_id", "BIGINT"),
    column("latitude", "DOUBLE"),
    column("longitude", "DOUBLE"),
    column("commodity", "VARCHAR", 73),
    column("commodity_id", "BIGINT"),
    column("price", "DOUBLE"),
    column("usdprice", "DOUBLE"),
  ];

  it("measures the price, not an id or a coordinate", () => {
    const roles = columnRoles(wfp);
    expect(roles.measures).toEqual(["price", "usdprice"]);
    expect(roles.measure).toBe("price");
    expect(roles.date).toBe("date");
    expect(roles.group).toBe("admin1");
  });

  it("still treats other numbers as measures", () => {
    expect(columnRoles([column("lateness", "DOUBLE"), column("flat_rate", "DOUBLE")]).measures).toEqual([
      "lateness",
      "flat_rate",
    ]);
  });
});
