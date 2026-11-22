import { motion } from "./tokens";
import type { AgentStep } from "./types";

// Illustrative content for the Landing demo. The page labels it as an example.
export const demoQuestion = "Which district had the steepest price rise?";

export type DemoStep = AgentStep & { delayMs: number };

export const demoSteps: readonly DemoStep[] = [
  {
    n: "1",
    label: "Understand",
    detail: '"steepest price rise" → percent change, grouped by district',
    ms: 40,
    delayMs: 0,
  },
  {
    n: "2",
    label: "Plan",
    detail: "filter 2025 → monthly mean → first and last → rank",
    ms: 310,
    delayMs: 260,
  },
  {
    n: "3",
    label: "Write SQL",
    detail: "one SELECT, read-only, checked by the parser",
    ms: 1200,
    delayMs: 560,
  },
  {
    n: "4",
    label: "Run",
    detail: 'Binder Error: no column named "region"',
    ms: 90,
    status: "critical",
    delayMs: 1000,
  },
  {
    n: "4b",
    label: "Repair",
    detail: "error text and failed SQL sent back, no rows. Re-ran clean",
    ms: 940,
    status: "serious",
    delayMs: 1340,
  },
  {
    n: "5",
    label: "Check",
    detail: "3 passed · 2 districts report under 3 months and were excluded",
    ms: 12,
    status: "warning",
    delayMs: 1760,
  },
  {
    n: "6",
    label: "Explain",
    detail: "written from the aggregated result only",
    ms: 800,
    delayMs: 2060,
  },
];

export const demoTiming = {
  answerMs: 2320,
  supportingMs: 2460,
  barsMs: 2600,
  valuesMs: 3000,
  tabsMs: 3200,
  staggerMs: motion["motion-stagger"],
} as const;

export const demoBars = [
  { label: "Nueva Ecija", percent: 34 },
  { label: "Pangasinan", percent: 27 },
  { label: "Tarlac", percent: 22 },
  { label: "Bulacan", percent: 19 },
  { label: "Pampanga", percent: 15 },
] as const;

export const demoTabs = ["SQL", "Rows 412", "Sent 1.4 kB", "Checks 3✓ 1⚠"] as const;

export const landingStats = [
  { figure: "2 datasets", label: "Public and bundled: food prices and province population" },
  { figure: "4 formats", label: "CSV, TSV, JSON and Parquet, read in your browser" },
  { figure: "No row values", label: "Sent to the model: your question and the column names" },
] as const;

export const landingSteps = [
  { n: "1", title: "Load", text: "Pick a public dataset or drop your own file. It is read in this tab." },
  { n: "2", title: "Ask", text: "Plain English. The agent plans, writes SQL and runs it here." },
  { n: "3", title: "Check", text: "The SQL, the rows, the payload and the checks, behind every answer." },
] as const;

export const landingTools = [
  { href: "/dataset", title: "Dataset", text: "Load, profile and clean. Every fix is recorded." },
  { href: "/analyst", title: "Analyst", text: "Questions in, answers with receipts out." },
  { href: "/dashboard", title: "Dashboard", text: "KPIs and the charts you pinned." },
  { href: "/reports", title: "Reports", text: "A written analysis, ready to export." },
  { href: "/pivot", title: "Pivot Tables", text: "Cross-tabulate and drill into any cell." },
  { href: "/sql", title: "SQL Lab", text: "Write it yourself. Read-only." },
  { href: "/ocr", title: "OCR Center", text: "Scans and PDFs into tables, on your device." },
  { href: "/sources", title: "Data Sources", text: "Read-only Postgres and MySQL." },
] as const;
