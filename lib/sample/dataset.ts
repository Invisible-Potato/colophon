import type { Fix } from "../types";

// Example content from the design boards. The workspace labels all of it as sample data.
export const sampleDataset = {
  fileName: "wfp_food_prices.parquet",
  detail: "1,204,338 rows · 8 cols",
  title: "Food prices, Philippines",
};

export type SampleFix = Fix & { problem: string; fixedLabel: string; actionLabel: string };

export const sampleFixes: readonly SampleFix[] = [
  {
    id: "dates",
    column: "price_dt",
    defect: "date-format",
    problem: "412 dates are written a second way",
    evidence: "15/04/2023 beside 2023-04-15",
    affected: 412,
    state: "applied",
    sql: "coalesce(try_strptime(price_dt, '%Y-%m-%d'), try_strptime(price_dt, '%d/%m/%Y'))",
    fixedLabel: "Reparsed as dates",
    actionLabel: "Reparse dates",
  },
  {
    id: "total",
    column: "*",
    defect: "totals-row",
    problem: "A total row at the bottom would double every sum",
    evidence: "TOTAL, , , , , , 58211930.4",
    affected: 1,
    state: "applied",
    sql: "district <> 'TOTAL'",
    fixedLabel: "Row removed",
    actionLabel: "Remove row",
  },
  {
    id: "price",
    column: "price",
    defect: "numeric-as-text",
    problem: "Stored as text in 2,310 rows",
    evidence: '"48.20 " with a trailing space',
    affected: 2310,
    state: "applied",
    sql: "try_cast(trim(price) AS DOUBLE)",
    fixedLabel: "Converted to number",
    actionLabel: "Convert to number",
  },
  {
    id: "unit",
    column: "unit",
    defect: "case-variants",
    problem: "KG, kg and Kg are counted as three different units",
    evidence: "KG 1,180,402 · kg 21,906 · Kg 2,030",
    affected: 23936,
    state: "undone",
    sql: "upper(unit)",
    fixedLabel: "Merged to KG",
    actionLabel: "Merge to KG",
  },
];

export const sampleColumns = [
  { name: "price_dt", type: "DATE", meaning: "Date the price was recorded", confirmed: true },
  { name: "district", type: "VARCHAR", meaning: "Province-level administrative district", confirmed: true },
  { name: "market", type: "VARCHAR", meaning: "Named market where the price was collected", confirmed: true },
  { name: "region", type: "VARCHAR", meaning: "Statistical region the district belongs to", confirmed: true },
  { name: "cm_name", type: "VARCHAR", meaning: "Commodity name, e.g. Rice (regular milled)", confirmed: false },
  { name: "unit", type: "VARCHAR", meaning: "Unit the price is quoted in: KG, L, or unit", confirmed: true },
  { name: "price", type: "DOUBLE", meaning: "Retail price in PHP for one unit", confirmed: true },
  { name: "usd_price", type: "DOUBLE", meaning: "Same price converted to USD, inferred and not confirmed", confirmed: false },
];

export type SampleProfileRow = {
  name: string;
  type: string;
  missing: string;
  sample: string;
  flagged?: boolean;
};

export const sampleProfile: readonly SampleProfileRow[] = [
  { name: "price_dt", type: "DATE", missing: "0.0%", sample: "2023-04-15" },
  { name: "district", type: "VARCHAR", missing: "0.0%", sample: "Nueva Ecija" },
  { name: "market", type: "VARCHAR", missing: "1.2%", sample: "Cabanatuan" },
  { name: "region", type: "VARCHAR", missing: "0.0%", sample: "Central Luzon" },
  { name: "cm_name", type: "VARCHAR", missing: "0.0%", sample: "Rice (regular milled)" },
  { name: "unit", type: "VARCHAR", missing: "0.0%", sample: "KG" },
  { name: "price", type: "DOUBLE", missing: "0.3%", sample: "48.20" },
  { name: "usd_price", type: "DOUBLE", missing: "41.8%", sample: "0.86", flagged: true },
];

export const sampleNextSteps = [
  { n: "1", title: "Profile", text: "Types, gaps and meanings, on this page." },
  { n: "2", title: "Ask", text: "Plain English. The agent plans and writes the SQL." },
  { n: "3", title: "Check", text: "The SQL, rows, payload and checks behind the answer." },
];

export const sampleOtherDatasets = [
  { kind: "HEALTH", name: "Appointment no-shows", meta: "110,527 rows · CSV" },
  { kind: "COMMUNITY", name: "Dengue cases by region", meta: "84,310 rows · CSV" },
];
