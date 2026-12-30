import type { Analysis, Check, ResultTable, SentRecord, VegaLiteSpec } from "../types";
import type { PlanReply } from "./schema";

const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * sha-256 over the column names and the rows, each row serialised canonically and the rows
 * sorted, so two runs that return the same rows in another order hash the same (BUILD.md §13).
 */
export async function hashResult(result: ResultTable) {
  const header = JSON.stringify(result.columns.map(({ name }) => name));
  const rows = result.rows.map((row) => JSON.stringify(row)).sort();
  const text = [header, ...rows].join("\n");
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

export type AnalysisParts = {
  id: string;
  question: string;
  reply: Pick<PlanReply, "plan" | "tables">;
  sql: string;
  table: string;
  result: ResultTable;
  checks: Check[];
  sent: SentRecord[];
  chart: VegaLiteSpec | null;
  answer: string;
  ms: number;
  tokens: number;
  model: string | null;
  promptVersion: string | null;
  datasetHash: string | null;
  /** Where the data came from; a file the visitor opened unless said otherwise. */
  datasetOrigin?: Analysis["datasetOrigin"];
  recipeId: string | null;
  fixesApplied: number;
  /** True when the visitor chose a name in the SQL. */
  editedByUser?: boolean;
  at: string;
};

/** The record an answer leaves behind. Phase 13's share links and exports read this shape. */
export async function toAnalysis(parts: AnalysisParts): Promise<Analysis> {
  return {
    id: parts.id,
    datasetHash: parts.datasetHash ?? "",
    datasetOrigin: parts.datasetOrigin ?? "file",
    recipeId: parts.recipeId,
    fixesApplied: parts.fixesApplied,
    question: parts.question,
    plan: parts.reply.plan,
    sql: parts.sql,
    tables: parts.reply.tables.length > 0 ? parts.reply.tables : [parts.table],
    editedByUser: parts.editedByUser ?? false,
    result: parts.result,
    resultHash: await hashResult(parts.result),
    checks: parts.checks,
    sent: parts.sent,
    chart: parts.chart,
    answer: parts.answer,
    // The free tier has no per-request price, so the cost is recorded as zero dollars.
    cost: { ms: parts.ms, tokens: parts.tokens, usd: 0, model: parts.model ?? "" },
    promptVersion: parts.promptVersion ?? "",
    at: parts.at,
  };
}
