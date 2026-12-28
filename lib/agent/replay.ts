import type { SharedLink } from "../share";
import { hashResult } from "./analysis";
import { failureText, openRecord, ranFrom, tablesIn, type AgentDeps, type AgentRun, type AskContext } from "./run";

/**
 * Computes a shared answer again, in this tab. It takes no way to reach the model, so opening a link can
 * never send a question or spend the reader's quota. The SQL goes through runGuarded like any other, and a
 * failure is shown rather than repaired, because a repair would be a different query from the one shared.
 */
export async function replayLink(
  link: SharedLink,
  context: AskContext,
  { run: runSql, now = () => performance.now() }: Pick<AgentDeps, "run" | "now">,
  leftOut = 0,
): Promise<AgentRun> {
  const { run, setStep, finish, conclude } = openRecord(link.question, context, now);
  const chart = link.chart ? { ...link.chart, rationale: "from a shared link" } : null;
  run.reply = { understanding: "", plan: link.plan, sql: link.sql, tables: [], chart, clarify: null, unanswerable: null };
  run.sql = link.sql;
  run.sources = link.data;
  run.tablesUsed = tablesIn(link.sql, link.data.map(({ table }) => table));

  const { outcome, ms } = await runSql(link.sql);
  const error = failureText(outcome);
  run.attempts.push({ sql: link.sql, status: outcome.status, error, ms });
  if (outcome.status !== "ok") {
    setStep({ n: "4", label: "Run", detail: error ?? "Failed", ms, status: "critical" });
    return finish("failed", error);
  }

  run.result = outcome.result;
  run.shared = { matches: (await hashResult(outcome.result)) === link.resultHash, leftOut };
  setStep({ n: "4", label: "Run", detail: ranFrom(outcome.result, run.tablesUsed), ms });
  await conclude(outcome.result, link.sql, { plan: link.plan, tables: run.tablesUsed, chart });
  return finish("answered");
}
