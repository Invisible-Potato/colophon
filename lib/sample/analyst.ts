import type { StatusKind } from "../status";
import type { AgentStep } from "../types";

// Example content from the design boards. The workspace labels all of it as sample data.
export const sampleQuestion = "Which district had the steepest price rise?";

export const sampleStarters: readonly { text: string; mark?: string; tone?: "warning" | "critical" }[] = [
  { text: "Average rice price by month" },
  { text: "Which commodity rose fastest?" },
  { text: "Where is the data thinnest?" },
  { text: "Which market is the biggest?", mark: "⚠", tone: "warning" },
  { text: "Does rainfall explain the spike?", mark: "✕", tone: "critical" },
];

export const sampleSteps: readonly AgentStep[] = [
  { n: "1", label: "Understand", detail: '"steepest price rise" → percent change, grouped by district', ms: 40 },
  { n: "2", label: "Plan", detail: "filter 2025 → monthly mean → first and last → rank", ms: 310 },
  { n: "3", label: "Write SQL", detail: "one SELECT, read-only, checked by the parser", ms: 1200 },
  { n: "4", label: "Run", detail: 'Binder Error: no column named "region_name"', ms: 90, status: "critical" },
  { n: "4b", label: "Repair", detail: "error text and failed SQL sent back, no rows. Re-ran clean", ms: 940, status: "serious" },
  { n: "5", label: "Check", detail: "3 passed · 2 districts report under 3 months and were excluded", ms: 12, status: "warning" },
  { n: "6", label: "Explain", detail: "written from the aggregated result only", ms: 800 },
];

export const sampleAnswerBars = [
  { label: "Nueva Ecija", value: "34%", percent: 100 },
  { label: "Pangasinan", value: "27%", percent: 79 },
  { label: "Tarlac", value: "22%", percent: 65 },
  { label: "Bulacan", value: "19%", percent: 56 },
  { label: "Pampanga", value: "15%", percent: 44 },
];

export type SampleResultRow = { district: string; pct: string; months: string };

export const sampleResultRows: readonly SampleResultRow[] = [
  { district: "Nueva Ecija", pct: "34.0", months: "9" },
  { district: "Pangasinan", pct: "27.4", months: "9" },
  { district: "Tarlac", pct: "22.1", months: "8" },
  { district: "Bulacan", pct: "18.9", months: "9" },
  { district: "Pampanga", pct: "15.2", months: "7" },
];

export const sampleSql = `WITH monthly AS (
  SELECT district, date_trunc('month', price_dt) AS m, avg(price) AS p
  FROM prices
  WHERE cm_name = 'Rice (regular milled)' AND price_dt >= DATE '2025-01-01'
  GROUP BY 1, 2
)
SELECT district,
       100.0 * (last(p ORDER BY m) - first(p ORDER BY m)) / first(p ORDER BY m) AS pct
FROM monthly GROUP BY district HAVING count(*) >= 3 ORDER BY pct DESC;`;

export const sampleSentBody = `{
  "question": "Which district had the steepest price rise?",
  "schema": [
    { "column": "district",  "type": "VARCHAR" },
    { "column": "cm_name",   "type": "VARCHAR" },
    { "column": "price",     "type": "DOUBLE"  },
    { "column": "price_dt",  "type": "DATE"    }
  ],
  "semantics": { "price": "retail price per kilo, PHP" },
  "rows_included": 0
}`;

export const sampleChecks: readonly { status: StatusKind; word: string; text: string }[] = [
  { status: "good", word: "Passed", text: "Result is non-empty: 412 rows" },
  { status: "good", word: "Passed", text: "No column is entirely null" },
  { status: "good", word: "Passed", text: "Date range falls inside the data: Jan to Sep 2025" },
  { status: "good", word: "Passed", text: "Input: every date was readable after cleaning, none left blank" },
  { status: "warning", word: "Caveat", text: "2 of 14 districts report fewer than 3 months and were excluded" },
];
