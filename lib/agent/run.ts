import { buildChartSpec } from "../chart";
import type { GuardedResult } from "../duck/client";
import { RESULT_ROW_LIMIT } from "../duck/client";
import { formatCount } from "../format";
import type { AgentStep, Analysis, Check, ColumnMeta, Fix, ResultTable, SentRecord, SourceFile, VegaLiteSpec } from "../types";
import { toAnalysis } from "./analysis";
import { writeAnswer, type WrittenAnswer } from "./answer";
import { mentions, runChecks, tally, worstKind, type JoinStats } from "./checks";
import type { NameHint, OtherNames, PickedName } from "./names";
import { buildPlanPayload, buildRepairPayload, byteLength, type PayloadContext } from "./payload";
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
  /** The first table, which the cleaning and the meanings belong to. */
  table: string;
  /** The tables the answer read: one, or two when it joined them. */
  tablesUsed: string[];
  status: "running" | "answered" | "clarify" | "unanswerable" | "failed";
  steps: TimelineStep[];
  /** Every request, in order, as the exact text that left this tab. */
  sent: SentRecord[];
  /** Every SQL statement run, including the ones that failed. */
  attempts: Attempt[];
  reply: PlanReply | null;
  sql: string | null;
  result: ResultTable | null;
  checks: Check[];
  answer: WrittenAnswer | null;
  chart: VegaLiteSpec | null;
  /** The finished record, once the question is answered. */
  analysis: Analysis | null;
  error: string | null;
  model: string | null;
  tokens: number;
  ms: number;
  promptVersion: string | null;
  remaining: number | null;
  datasetHash: string | null;
  recipeId: string | null;
  fixesApplied: number;
  /** The fixes in force when this ran, for the export and for a share link. */
  appliedFixes: Fix[];
  /** The loaded files, the first table's first. */
  sources: SourceFile[];
  /** Set when this ran from a share link: whether the result is the one the link was made with. */
  shared: { matches: boolean; leftOut: number } | null;
  /** Searches in the SQL that match no row, with the names the data has. Found in this tab, after the answer. */
  missing: NameHint[];
  /** Other names the model was asked for when nothing in the data was close. Null when it was not asked. */
  otherNames: { status: "asking" | "given" | "failed"; given: OtherNames[]; error: string | null } | null;
  /** Names the visitor chose in place of the model's guess. */
  picked: PickedName[];
  at: string;
};

export type AskContext = PayloadContext & {
  /** The profile, the fixes, unconfirmed columns and join counts, for the checks. They stay in this tab. */
  profile?: readonly ColumnMeta[];
  fixes?: readonly Fix[];
  unconfirmed?: readonly string[];
  joinStats?: JoinStats | null;
  datasetHash: string | null;
  datasetOrigin?: Analysis["datasetOrigin"];
  recipeId: string | null;
  fixesApplied: number;
  sources?: readonly SourceFile[];
};

export type AgentDeps = {
  /** Sends one serialised body and returns the route's reply. */
  post: (body: string) => Promise<AskResponse>;
  run: (sql: string) => Promise<{ outcome: GuardedResult; ms: number }>;
  now?: () => number;
};

export function failureText(outcome: GuardedResult) {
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

/**
 * The record of one question, and the steps that need no model. A question and a share link both keep their
 * record here, so an answer opened from a link gets the same checks and the same receipts.
 */
export function openRecord(
  question: string,
  context: AskContext,
  now: () => number,
  onUpdate: (run: AgentRun) => void = () => undefined,
) {
  const startedAt = now();
  const run: AgentRun = {
    id: crypto.randomUUID(),
    question: question.trim(),
    table: context.tables[0]?.name ?? "",
    tablesUsed: [],
    status: "running",
    steps: [],
    sent: [],
    attempts: [],
    reply: null,
    sql: null,
    result: null,
    checks: [],
    answer: null,
    chart: null,
    analysis: null,
    error: null,
    model: null,
    tokens: 0,
    ms: 0,
    promptVersion: null,
    remaining: null,
    datasetHash: context.datasetHash,
    recipeId: context.recipeId,
    fixesApplied: context.fixesApplied,
    appliedFixes: (context.fixes ?? []).filter((fix) => fix.state === "applied"),
    sources: [...(context.sources ?? [])],
    shared: null,
    missing: [],
    otherNames: null,
    picked: [],
    at: new Date().toISOString(),
  };

  const publish = () => {
    run.ms = Math.round(now() - startedAt);
    onUpdate({ ...run, steps: [...run.steps], sent: [...run.sent], attempts: [...run.attempts], checks: [...run.checks] });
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

  /** Steps 5 and 6 run here, on the result, with nothing sent anywhere. */
  async function conclude(result: ResultTable, sql: string, reply: Pick<PlanReply, "plan" | "tables" | "chart">) {
    const checkStarted = now();
    run.checks = runChecks(result, {
      question: run.question,
      sql,
      profile: context.profile ?? [],
      fixes: context.fixes ?? [],
      unconfirmed: context.unconfirmed ?? [],
      joinStats: context.joinStats ?? null,
    });
    const { passed, caveats } = tally(run.checks);
    const firstCaveat = run.checks.find(({ kind }) => kind !== "good");
    setStep({
      n: "5",
      label: "Check",
      detail: `${passed} passed${caveats > 0 ? ` · ${caveats} to note${firstCaveat ? `: ${firstCaveat.detail}` : ""}` : ""}`,
      ms: Math.round(now() - checkStarted),
      status: worstKind(run.checks),
    });

    const explainStarted = now();
    run.answer = writeAnswer(result);
    run.chart = buildChartSpec(reply.chart, result, run.question);
    setStep({
      n: "6",
      label: "Explain",
      detail: "Written in this tab from the result. Nothing was sent",
      ms: Math.round(now() - explainStarted),
    });

    run.ms = Math.round(now() - startedAt);
    run.analysis = await toAnalysis({
      id: run.id,
      question: run.question,
      reply,
      sql,
      table: run.table,
      result,
      checks: run.checks,
      sent: run.sent,
      chart: run.chart,
      answer: run.answer.text,
      ms: run.ms,
      tokens: run.tokens,
      model: run.model,
      promptVersion: run.promptVersion,
      datasetHash: context.datasetHash,
      datasetOrigin: context.datasetOrigin,
      recipeId: context.recipeId,
      fixesApplied: context.fixesApplied,
      editedByUser: run.picked.length > 0,
      at: run.at,
    });
  }

  return { run, publish, setStep, finish, conclude };
}

/** The tables a statement names, or the first table when it names none. */
export function tablesIn(sql: string, names: readonly string[]) {
  const named = names.filter((name) => mentions(sql, name));
  return named.length > 0 ? named : names.slice(0, 1);
}

export const ranFrom = (result: ResultTable, tables: readonly string[]) => `${rowsText(result)} from ${tables.join(" joined with ")}`;

export async function askQuestion(
  question: string,
  context: AskContext,
  deps: AgentDeps,
  onUpdate?: (run: AgentRun) => void,
): Promise<AgentRun> {
  const now = deps.now ?? (() => performance.now());
  const { run, publish, setStep, finish, conclude } = openRecord(question, context, now, onUpdate);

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

  const plan = await call(buildPlanPayload(run.question, context), "plan");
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
    run.tablesUsed = tablesIn(sql, context.tables.map(({ name }) => name));
    const { outcome, ms } = await deps.run(sql);
    const error = failureText(outcome);
    run.attempts.push({ sql, status: outcome.status, error, ms });

    if (outcome.status === "ok") {
      run.result = outcome.result;
      if (repairs === 0) {
        setStep({ n: "4", label: "Run", detail: ranFrom(outcome.result, run.tablesUsed), ms });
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
      await conclude(outcome.result, sql, reply);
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
      buildRepairPayload(run.question, context, { sql, error: error ?? "", attempt: repairs }),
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
export async function postToRoute<Reply = AskResponse>(body: string): Promise<Reply | { ok: false; error: string }> {
  const response = await fetch("/api/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    signal: AbortSignal.timeout(150_000),
  });
  try {
    return (await response.json()) as Reply;
  } catch {
    return { ok: false, error: `The server answered with HTTP ${response.status}.` };
  }
}
