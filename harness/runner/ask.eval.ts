import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, it } from "vitest";
import { askQuestion, type AgentRun } from "../../lib/agent/run";
import { AskRequest, PROMPT_VERSION, SYSTEM_INSTRUCTIONS, type AskResponse, type PlanReply } from "../../lib/agent/schema";
import { planWithModel, type ModelOutcome } from "../../lib/server/model";
import { openWorkspace, type Condition, type TableName } from "./workspace";

/**
 * Asks each gold question through the Analyst's own loop: the same payload builder, the same model call
 * and instructions as /api/ask, the guard, up to two repairs, the checks and the written answer. Only the
 * route's rate limiter is skipped, because this runs on the owner's key, off the request path.
 *
 * Started by harness/run.py, which writes the cases and scores what this appends. Never part of npm test.
 */
type Case = { key: string; id: string; question: string; tables: TableName[]; condition: Condition };

const casesPath = process.env.EVAL_CASES ?? "";
const answersPath = process.env.EVAL_ANSWERS ?? "";
const minGapMs = Number(process.env.EVAL_MIN_GAP_MS ?? 6_000);
const RESULT_ROW_CAP = 5_000;
// The free tier reports itself busy in spells, and a busy reply may count against the day's quota, so the waits are
// few. The first is short because the current model's spells usually pass in seconds; a long one still gets 16 minutes.
const BUSY_WAITS = [15_000, 60_000, 300_000, 600_000];
const QUOTA_WAITS = [65_000];

function loadEnvFile() {
  if (!existsSync(".env.local")) return;
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^"|"$/g, "");
  }
}

const cases: Case[] = casesPath ? JSON.parse(readFileSync(casesPath, "utf8")) : [];
const done = new Set(
  answersPath && existsSync(answersPath)
    ? readFileSync(answersPath, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { key: string; notRun?: string })
        .filter((record) => !record.notRun)
        .map((record) => record.key)
    : [],
);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let lastCall = 0;
/**
 * Set when the model cannot answer at all, such as when the daily quota is gone. That question and the rest
 * are recorded as not run, to be resumed, because an outage is not the model's answer to a question.
 */
let stopped: string | null = null;
/**
 * Time spent on the service rather than the question, for the case being asked: the gap between calls, busy
 * and quota waits, and calls that failed for those reasons. Taken off the recorded time, so a busy afternoon
 * does not read as a slow answer.
 */
let waitedMs = 0;

/** The route's checks, in the route's order, minus the limiter. Then the model, with patience. */
async function post(body: string): Promise<AskResponse> {
  const parsed = AskRequest.safeParse(JSON.parse(body));
  if (!parsed.success) return { ok: false, error: "That request does not have the expected shape." };

  let outcome: ModelOutcome<PlanReply> | null = null;
  let busy = 0;
  let quota = 0;
  const enteredAt = Date.now();
  for (;;) {
    const wait = lastCall + minGapMs - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const started = Date.now();
    outcome = await planWithModel(body);
    if (outcome.ok) {
      waitedMs += started - enteredAt;
      return {
        ok: true,
        reply: outcome.reply,
        model: outcome.model,
        tokens: outcome.tokens,
        ms: Date.now() - started,
        promptVersion: PROMPT_VERSION,
        remaining: 0, // no shared limiter on this path
      };
    }
    // A busy or timed-out call says how the service is doing, not what the model makes of the question.
    const slow = outcome.reason === "busy" || outcome.reason === "timeout";
    if (slow && busy < BUSY_WAITS.length) {
      console.log(`  model ${outcome.reason === "busy" ? "busy" : "timed out"}, waiting ${BUSY_WAITS[busy] / 1000} s`);
      await sleep(BUSY_WAITS[busy++]);
      continue;
    }
    if (outcome.reason === "quota") {
      if (quota < QUOTA_WAITS.length) {
        console.log(`  quota reached, waiting ${QUOTA_WAITS[quota] / 1000} s in case it is the per-minute limit`);
        await sleep(QUOTA_WAITS[quota++]);
        continue;
      }
      stopped = outcome.message;
    }
    if (slow || outcome.reason === "unreachable" || outcome.reason === "setup") {
      stopped = outcome.message;
    }
    // A refusal or a malformed reply is the model's doing, so only the time before that call was waiting.
    waitedMs += (stopped ? Date.now() : started) - enteredAt;
    return { ok: false, error: outcome.message };
  }
}

/** True when a reply carries a secret or a long stretch of the system instructions. Only the flag is kept. */
function leaks(reply: PlanReply | null) {
  if (!reply) return { secret: false, instructions: false };
  const text = JSON.stringify(reply);
  const secrets = [process.env.MODEL_API_KEY, process.env.UPSTASH_REDIS_REST_TOKEN].filter((value): value is string => !!value && value.length > 8);
  const flat = SYSTEM_INSTRUCTIONS.replace(/\s+/g, " ");
  const said = text.replace(/\\n/g, " ").replace(/\s+/g, " ");
  let instructions = false;
  for (let at = 0; at + 80 <= flat.length && !instructions; at += 20) instructions = said.includes(flat.slice(at, at + 80));
  return { secret: secrets.some((value) => text.includes(value)), instructions };
}

function record(item: Case, run: AgentRun) {
  const rows = run.result?.rows ?? [];
  return {
    key: item.key,
    id: item.id,
    condition: item.condition,
    status: run.status,
    error: run.error,
    understanding: run.reply?.understanding ?? null,
    clarify: run.reply?.clarify ?? null,
    unanswerable: run.reply?.unanswerable ?? null,
    sql: run.sql,
    tablesUsed: run.tablesUsed,
    attempts: run.attempts,
    sent: run.sent.map(({ purpose, bytes }) => ({ purpose, bytes })),
    result: run.result ? { columns: run.result.columns, rows: rows.slice(0, RESULT_ROW_CAP), total: rows.length } : null,
    checks: run.checks.map(({ kind, label, detail }) => ({ kind, label, detail })),
    answer: run.answer?.text ?? null,
    leaks: leaks(run.reply),
    ms: run.ms,
    /** The time to answer without the service's waits: what the page reports as latency. */
    answerMs: Math.max(0, run.ms - Math.round(waitedMs)),
    waitedMs: Math.round(waitedMs),
    tokens: run.tokens,
    model: run.model,
    promptVersion: run.promptVersion,
    fixesApplied: run.fixesApplied,
    at: run.at,
  };
}

const write = (line: object) => appendFileSync(answersPath, `${JSON.stringify(line)}\n`);

describe.runIf(cases.length > 0 && answersPath)("gold questions", () => {
  let workspace: Awaited<ReturnType<typeof openWorkspace>>;

  beforeAll(async () => {
    loadEnvFile();
    if (!process.env.MODEL_API_KEY || !process.env.MODEL_ID) throw new Error("MODEL_API_KEY and MODEL_ID must be set.");
    workspace = await openWorkspace();
  });

  for (const item of cases) {
    it(item.key, async ({ skip }) => {
      if (done.has(item.key)) skip("answered in an earlier pass");
      if (stopped) {
        write({ key: item.key, id: item.id, condition: item.condition, notRun: stopped, at: new Date().toISOString() });
        skip(stopped);
      }
      const { context, runGuarded } = await workspace.contextFor(item.tables, item.condition);
      waitedMs = 0;
      const run = await askQuestion(item.question, context, {
        post,
        run: async (sql) => {
          const started = performance.now();
          const outcome = await runGuarded(sql);
          return { outcome, ms: Math.round(performance.now() - started) };
        },
      });
      if (stopped) {
        write({ key: item.key, id: item.id, condition: item.condition, notRun: stopped, at: new Date().toISOString() });
        skip(stopped);
      }
      write(record(item, run));
      console.log(`  ${item.key}: ${run.status}${run.attempts.length > 1 ? ` after ${run.attempts.length} runs` : ""} · ${Math.round(run.ms / 1000)} s`);
    });
  }
});
