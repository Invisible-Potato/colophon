import type { TopLevelSpec } from "vega-lite";

export type VegaLiteSpec = TopLevelSpec;

// CLAUDE.md §5 uses ResultTable without defining it. This is the smallest shape
// that holds a result; reconcile it with BUILD.md §7–8 before phase 1 relies on it.
export type ResultTable = {
  columns: { name: string; type: string }[];
  rows: unknown[][];
};

/** Profile data for the Dataset page. Sample values must never reach a model payload. */
export type ColumnMeta = {
  name: string;
  type: string;
  missing: number | null;
  distinct: number | null;
  sample: string | null;
  /** Earliest and latest value, for date and timestamp columns only. */
  min?: string | null;
  max?: string | null;
};

export type Analysis = {
  id: string;
  datasetHash: string; // sha-256 of the loaded bytes, first 16 hex
  datasetOrigin: "file" | "bundled"; // provenance, shown in the UI
  recipeId: string | null; // the cleaning recipe in force when this ran
  fixesApplied: number; // drives "computed after 3 fixes"
  question: string;
  plan: string[];
  sql: string;
  tables: string[]; // one or two; a join analysis names both
  editedByUser: boolean;
  result: ResultTable;
  resultHash: string; // order-insensitive unless the question asked for order
  checks: Check[];
  sent: SentRecord[]; // one per model call, in order
  chart: VegaLiteSpec | null;
  answer: string;
  cost: { ms: number; tokens: number; usd: number; model: string };
  promptVersion: string;
  at: string; // ISO 8601
};

export type AgentStep = {
  n: "1" | "2" | "3" | "4" | "4b" | "5" | "6"; // plain numerals — rule 8
  label: "Understand" | "Plan" | "Write SQL" | "Run" | "Repair" | "Check" | "Explain";
  detail: string;
  ms: number;
  status?: "good" | "warning" | "serious" | "critical";
};

export type Check = {
  kind: "good" | "warning" | "serious" | "critical";
  label: string; // "Coverage uneven"
  detail: string; // "2 districts have under 3 months of data"
  ms: number;
};

export type SentRecord = {
  // "explain" is never sent: the answer is written in the browser (CLAUDE.md §10, decision 6).
  purpose: "plan" | "repair" | "explain" | "meanings" | "names";
  body: unknown; // the literal object that was serialised
  bytes: number; // Blob size of JSON.stringify(body)
  at: string;
};

/** What a fix needs beyond its defect and column. Checked against allow-lists before use. */
export type FixParams = {
  formats?: string[]; // date-format: the formats found in this column
  keyColumns?: string[]; // totals-row: the columns that are empty or say "total"
};

export type Fix = {
  id: string;
  column: string | "*";
  defect:
    | "date-format"
    | "totals-row"
    | "numeric-as-text"
    | "case-variants"
    | "trailing-space"
    | "null-sentinel";
  evidence: string; // what the user was shown: '15/04/2023 beside 2023-04-15'
  affected: number;
  state: "applied" | "left" | "undone";
  sql: string; // the expression that implements it, kept as a record and never executed
  params?: FixParams;
};

/** One loaded file, as an answer names it: the file, the table it became, and its bytes' fingerprint. */
export type SourceFile = { file: string; table: string; hash: string | null };

export type CleaningRecipe = {
  id: string;
  datasetHash: string; // binds a recipe to a file's bytes, not its name
  fixes: Fix[];
  at: string;
};
