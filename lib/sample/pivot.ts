// Example content from the design board. The workspace labels all of it as sample data.
export const pivotDistricts = ["Nueva Ecija", "Pangasinan", "Tarlac", "Bulacan", "Laguna"];
export const pivotQuarters = ["Q1 2025", "Q2 2025", "Q3 2025", "Q4 2025"];

const averages = [
  [48.1, 52.4, 61.2, 64.6],
  [47.5, 50.8, 57.9, 60.9],
  [46.9, 49.7, 55.4, 57.2],
  [49.2, 51.1, 54.8, 56.3],
  [50.4, 52.0, 53.7, 55.1],
];

const counts = [
  [1102, 1188, 1284, 1240],
  [980, 1014, 1096, 1070],
  [742, 768, 806, 790],
  [1320, 1366, 1402, 1388],
  [604, 622, 648, 630],
];

export type Aggregate = "sum" | "avg" | "count";

export const aggregateNames: Record<Aggregate, string> = { sum: "Sum", avg: "Average", count: "Count" };

const whole = (value: number) => Math.round(value).toLocaleString("en-US");
const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);

function format(aggregate: Aggregate, cells: readonly (readonly [number, number])[]) {
  const pick = ([r, c]: readonly [number, number]) => ({ avg: averages[r][c], n: counts[r][c] });
  const values = cells.map(pick);
  if (aggregate === "count") return whole(total(values.map((v) => v.n)));
  if (aggregate === "sum") return `₱${whole(total(values.map((v) => v.avg * v.n)))}`;
  return `₱${(total(values.map((v) => v.avg)) / values.length).toFixed(2)}`;
}

const allRows = pivotDistricts.map((_, r) => r);
const allColumns = pivotQuarters.map((_, c) => c);

export const pivotCell = (aggregate: Aggregate, r: number, c: number) => format(aggregate, [[r, c]]);
export const pivotRowTotal = (aggregate: Aggregate, r: number) =>
  format(aggregate, allColumns.map((c) => [r, c] as const));
export const pivotColumnTotal = (aggregate: Aggregate, c: number) =>
  format(aggregate, allRows.map((r) => [r, c] as const));
export const pivotGrandTotal = (aggregate: Aggregate) =>
  format(aggregate, allRows.flatMap((r) => allColumns.map((c) => [r, c] as const)));
export const pivotCellRows = (r: number, c: number) => counts[r][c].toLocaleString("en-US");

export const pivotFields = [
  { name: "district", kind: "A", used: true },
  { name: "market", kind: "A", used: false },
  { name: "commodity", kind: "A", used: true },
  { name: "price_dt", kind: "◷", used: true },
  { name: "price", kind: "#", used: true },
  { name: "unit", kind: "A", used: false },
  { name: "currency", kind: "A", used: false },
  { name: "source", kind: "A", used: false },
];

export type PivotRow = { date: string; market: string; price: string; unit: string };

export const pivotDrillRows: readonly PivotRow[] = [
  { date: "2025-07-04", market: "Cabanatuan City", price: "62.40", unit: "KG" },
  { date: "2025-07-11", market: "Gapan Public Mkt", price: "60.80", unit: "KG" },
  { date: "2025-08-02", market: "San Jose City", price: "64.50", unit: "KG" },
  { date: "2025-09-19", market: "Cabanatuan City", price: "66.10", unit: "KG" },
];
