import type { GuardedResult } from "../duck/client";
import { RESULT_ROW_LIMIT } from "../duck/client";
import { formatCount } from "../format";
import type { AgentStep, ResultTable, SentRecord } from "../types";
import { buildPlanPayload, buildRepairPayload, byteLength, type SchemaSource } from "./payload";
import { MAX_REPAIRS, type AskResponse, type PlanReply } from "./schema";

export type TimelineStep = AgentStep & {
  delayMs?: number;
  /** Shown instead of a duration, for steps that share one model call. */
  msLabel?: string;
};

export type Attempt = { sql: string; status: GuardedResult["status"]; error: string | null; ms: number };

export type AgentRun = {
  id: string;
  question: string;
  table: string;
  status: "running" | "answered" | "clarify" | "unanswerable" | "failed";
  steps: TimelineStep[];
  /** Every request, in order, as the exact text that left this tab. */
  sent: SentRecord[];
  /** Every SQL statement run, including the ones that failed. */
  attempts: Attempt[];
  reply: PlanReply | null;
  sql: string | null;
  result: ResultTable | null;
  error: string | null;
  model: string | null;
  tokens: number;
  ms: number;
  promptVersion: string | null;
  remaining: number | null;
  datasetHash: string | null;
  recipeId: string | null;
  fixesApplied: number;
  at: string;
};

export type AskContext = {
  table: string;
  columns: readonly SchemaSource[];
  datasetHash: string | null;
  recipeId: string | null;
  fixesApplied: number;
};

export type AgentDeps = {
  /** Sends one serialised body and returns the route's reply. */
  post: (body: string) => Promise<AskResponse>;
  run: (sql: string) => Promise<{ outcome: GuardedResult; ms: number }>;
  now?: () => number;
};

function failureText(outcome: GuardedResult) {
  switch (outcome.status) {
    case "refused":
      return `Refused by the guard: ${outcome.reason}`;
    case "failed":
      return outcome.error;
    case "too-large":
      return `The result has more than ${formatCount(RESULT_ROW_LIMIT)} rows. Aggregate or filter it.`;
    case "timed-out":
      return "Stopped after 10 seconds.";
    default:
      return null;
  }
}

const rowsText = (result: ResultTable) => `${formatCount(result.rows.length)} ${result.rows.length === 1 ? "row" : "rows"}`;

export async function askQuestion(
  question: string,
  context: AskContext,
  deps: AgentDeps,
  onUpdate: (run: AgentRun) => void = () => undefined,
): Promise<AgentRun> {
  const now = deps.now ?? (() => performance.now());
  const startedAt = now();
  const run: AgentRun = {
    id: crypto.randomUUID(),
    question: question.trim(),
    table: context.table,
    status: "running",
    steps: [],
    sent: [],
    attempts: [],
    reply: null,
    sql: null,
    result: null,
    error: null,
    model: null,
    tokens: 0,
    ms: 0,
    promptVersion: null,
    remaining: null,
    datasetHash: context.datasetHash,
    recipeId: context.recipeId,
    fixesApplied: context.fixesApplied,
    at: new Date().toISOString(),
  };

  const publish = () => {
    run.ms = Math.round(now() - startedAt);
    onUpdate({ ...run, steps: [...run.steps], sent: [...run.sent], attempts: [...run.attempts] });
  };
  const setStep = (step: TimelineStep) => {
    const index = run.steps.findIndex((item) => item.n === step.n);
    if (index >= 0) run.steps[index] = step;
    else run.steps.push(step);
    publish();
  };
  const finish = (status: AgentRun["status"], error: string | null = null) => {
    run.status = status;
    run.error = error;
    publish();
    return run;
  };

  async function call(body: string, purpose: SentRecord["purpose"]) {
    run.sent.push({ purpose, body, bytes: byteLength(body), at: new Date().toISOString() });
    publish();
    const started = now();
    let response: AskResponse;
    try {
      response = await deps.post(body);
    } catch {
      response = { ok: false, error: "The request could not reach the server." };
    }
    if (response.ok) {
      run.tokens += response.tokens;
      run.model = response.model;
      run.promptVersion = response.promptVersion;
      run.remaining = response.remaining;
    }
    return { response, ms: Math.round(now() - started) };
  }

  const plan = await call(buildPlanPayload(run.question, context.table, context.columns), "plan");
  if (!plan.response.ok) {
    setStep({ n: "1", label: "Understand", detail: plan.response.error, ms: plan.ms, status: "critical" });
    return finish("failed", plan.response.error);
  }

  const reply = plan.response.reply;
  run.reply = reply;
  setStep({ n: "1", label: "Understand", detail: reply.understanding, ms: plan.ms });

  if (reply.clarify) {
    setStep({ n: "2", label: "Plan", detail: `Stopped to ask: ${reply.clarify.question}`, ms: 0, msLabel: "same call", status: "warning" });
    return finish("clarify");
  }
  if (reply.unanswerable) {
    setStep({
      n: "2",
      label: "Plan",
      detail: `Cannot be answered from this table: ${reply.unanswerable.missing}`,
      ms: 0,
      msLabel: "same call",
      status: "critical",
    });
    return finish("unanswerable");
  }

  setStep({ n: "2", label: "Plan", detail: reply.plan.join(" → "), ms: 0, msLabel: "same call" });
  setStep({ n: "3", label: "Write SQL", detail: "One statement, checked by the guard before it runs", ms: 0, msLabel: "same call" });

  let sql = reply.sql;
  let repairMs = 0;
  for (let repairs = 0; ; ) {
    run.sql = sql;
    const { outcome, ms } = await deps.run(sql);
    const error = failureText(outcome);
    run.attempts.push({ sql, status: outcome.status, error, ms });

    if (outcome.status === "ok") {
      run.result = outcome.result;
      if (repairs === 0) {
        setStep({ n: "4", label: "Run", detail: `${rowsText(outcome.result)} from ${context.table}`, ms });
      } else {
        // The failed run keeps its step: a failure that disappears once fixed is not evidence.
        setStep({
          n: "4b",
          label: "Repair",
          detail: `Engine error and failed SQL sent back, no rows. Re-ran clean after ${repairs} ${repairs === 1 ? "repair" : "repairs"}: ${rowsText(outcome.result)}`,
          ms: repairMs + ms,
          status: "serious",
        });
      }
      return finish("answered");
    }

    if (repairs === 0) setStep({ n: "4", label: "Run", detail: error ?? "Failed", ms, status: "critical" });
    if (outcome.status === "timed-out" || repairs === MAX_REPAIRS) {
      if (repairs > 0) {
        setStep({
          n: "4b",
          label: "Repair",
          detail: `Still failing after ${repairs} ${repairs === 1 ? "repair" : "repairs"}: ${error}`,
          ms: repairMs + ms,
          status: "critical",
        });
      }
      return finish("failed", error);
    }

    repairs += 1;
    repairMs += ms;
    setStep({
      n: "4b",
      label: "Repair",
      detail: `Repair ${repairs} of ${MAX_REPAIRS}: sending the engine error and the failed SQL, no rows`,
      ms: repairMs,
      status: "serious",
    });
    const repair = await call(
      buildRepairPayload(run.question, context.table, context.columns, { sql, error: error ?? "", attempt: repairs }),
      "repair",
    );
    repairMs += repair.ms;
    const repaired = repair.response.ok ? repair.response.reply.sql.trim() : "";
    if (!repair.response.ok || !repaired) {
      const message = repair.response.ok ? "The model did not return new SQL." : repair.response.error;
      setStep({ n: "4b", label: "Repair", detail: `Repair ${repairs} failed: ${message}`, ms: repairMs, status: "critical" });
      return finish("failed", message);
    }
    sql = repaired;
  }
}

/** The browser path: our route, our key, rate limited. */
export async function postToRoute(body: string): Promise<AskResponse> {
  const response = await fetch("/api/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    signal: AbortSignal.timeout(150_000),
  });
  try {
    return (await response.json()) as AskResponse;
  } catch {
    return { ok: false, error: `The server answered with HTTP ${response.status}.` };
  }
}
