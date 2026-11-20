import { describe, expect, it } from "vitest";
import type { GuardedResult } from "../duck/client";
import { askQuestion, type AgentDeps, type AskContext } from "./run";
import type { AskResponse, PlanReply } from "./schema";

const context: AskContext = {
  tables: [
    {
      name: "prices",
      columns: [
        { name: "district", type: "VARCHAR" },
        { name: "price", type: "DOUBLE" },
      ],
    },
  ],
  join: null,
  semantics: {},
  datasetHash: "0123456789abcdef",
  recipeId: "recipe-1",
  fixesApplied: 2,
};

const plan = (overrides: Partial<PlanReply> = {}): PlanReply => ({
  understanding: "Average price per district",
  plan: ["Group by district", "Average the price"],
  sql: 'SELECT "district", avg("price") AS p FROM "prices" GROUP BY 1',
  tables: ["prices"],
  chart: null,
  unanswerable: null,
  clarify: null,
  ...overrides,
});

const answer = (reply: PlanReply): AskResponse => ({
  ok: true,
  reply,
  model: "test-model",
  tokens: 100,
  ms: 5,
  promptVersion: "plan-v1",
  remaining: 20,
});

const ok: GuardedResult = { status: "ok", result: { columns: [{ name: "district", type: "Utf8" }], rows: [["A"], ["B"]] } };
const fail = (sql: string): GuardedResult => ({
  status: "failed",
  sql,
  error: "Binder Error: Referenced column \"region\" not found in FROM clause!",
});

function scripted(replies: AskResponse[], outcomes: GuardedResult[]) {
  const bodies: string[] = [];
  const runs: string[] = [];
  const deps: AgentDeps = {
    post: async (body) => {
      bodies.push(body);
      const next = replies.shift();
      if (!next) throw new Error("No more scripted replies");
      return next;
    },
    run: async (sql) => {
      runs.push(sql);
      const next = outcomes.shift();
      if (!next) throw new Error("No more scripted outcomes");
      return { outcome: next, ms: 3 };
    },
  };
  return { deps, bodies, runs };
}

describe("the agent loop", () => {
  it("answers in one pass when the SQL runs", async () => {
    const { deps, bodies } = scripted([answer(plan())], [ok]);
    const run = await askQuestion("Average price by district?", context, deps);
    expect(run.status).toBe("answered");
    expect(run.steps.map(({ n }) => n)).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(run.steps.find(({ n }) => n === "6")?.detail).toContain("Nothing was sent");
    expect(run.answer?.text).toBe("A, B.");
    expect(run.checks.length).toBeGreaterThan(0);
    expect(run.analysis).toMatchObject({
      question: "Average price by district?",
      sql: plan().sql,
      plan: plan().plan,
      fixesApplied: 2,
      recipeId: "recipe-1",
      datasetOrigin: "file",
      editedByUser: false,
    });
    expect(run.analysis?.resultHash).toMatch(/^[0-9a-f]{64}$/);
    expect(run.sent).toHaveLength(1);
    expect(run.sent[0].body).toBe(bodies[0]);
    expect(run.sent[0].bytes).toBe(new TextEncoder().encode(bodies[0]).byteLength);
    expect(run).toMatchObject({ datasetHash: "0123456789abcdef", recipeId: "recipe-1", fixesApplied: 2, remaining: 20 });
  });

  it("repairs a failed query and keeps both steps in the record", async () => {
    const broken = 'SELECT "region" FROM "prices"';
    const { deps, bodies, runs } = scripted(
      [answer(plan({ sql: broken })), answer(plan())],
      [fail(broken), ok],
    );
    const run = await askQuestion("Average price by district?", context, deps);

    expect(run.status).toBe("answered");
    expect(runs).toEqual([broken, plan().sql]);
    const run4 = run.steps.find(({ n }) => n === "4");
    const repair = run.steps.find(({ n }) => n === "4b");
    expect(run4).toMatchObject({ status: "critical", label: "Run" });
    expect(run4?.detail).toContain("region");
    expect(repair).toMatchObject({ status: "serious", label: "Repair" });
    expect(repair?.detail).toContain("Re-ran clean after 1 repair");

    expect(run.sent.map(({ purpose }) => purpose)).toEqual(["plan", "repair"]);
    const repairBody = JSON.parse(bodies[1]);
    expect(repairBody).toMatchObject({ purpose: "repair", attempt: 1, failed_sql: broken, rows_included: 0 });
    expect(repairBody.engine_error).toContain("Binder Error");
    expect(run.attempts.map(({ status }) => status)).toEqual(["failed", "ok"]);
  });

  it("stops after two repairs and says so", async () => {
    const broken = 'SELECT "region" FROM "prices"';
    const { deps } = scripted(
      [answer(plan({ sql: broken })), answer(plan({ sql: broken })), answer(plan({ sql: broken }))],
      [fail(broken), fail(broken), fail(broken)],
    );
    const run = await askQuestion("q", context, deps);
    expect(run.status).toBe("failed");
    expect(run.sent).toHaveLength(3);
    expect(run.attempts).toHaveLength(3);
    expect(run.steps.find(({ n }) => n === "4")?.status).toBe("critical");
    expect(run.steps.find(({ n }) => n === "4b")).toMatchObject({ status: "critical" });
    expect(run.steps.find(({ n }) => n === "4b")?.detail).toContain("Still failing after 2 repairs");
  });

  it("treats a guard refusal as a failure to repair, not a crash", async () => {
    const { deps, bodies } = scripted(
      [answer(plan({ sql: "DROP TABLE prices" })), answer(plan())],
      [{ status: "refused", reason: "Only one read-only SELECT can run here.", sql: "DROP TABLE prices" }, ok],
    );
    const run = await askQuestion("q", context, deps);
    expect(run.status).toBe("answered");
    expect(JSON.parse(bodies[1]).engine_error).toContain("Refused by the guard");
  });

  it("does not repair a query that timed out", async () => {
    const { deps } = scripted([answer(plan())], [{ status: "timed-out", sql: "x" }]);
    const run = await askQuestion("q", context, deps);
    expect(run.status).toBe("failed");
    expect(run.sent).toHaveLength(1);
  });

  it("stops to ask when the question is ambiguous, and runs nothing", async () => {
    const { deps, runs } = scripted(
      [answer(plan({ sql: "", clarify: { question: "By volume or by count?", options: ["Volume", "Count"] } }))],
      [],
    );
    const run = await askQuestion("Which market is biggest?", context, deps);
    expect(run.status).toBe("clarify");
    expect(runs).toEqual([]);
    expect(run.steps.at(-1)).toMatchObject({ status: "warning" });
  });

  it("says when the table cannot answer, and runs nothing", async () => {
    const { deps, runs } = scripted(
      [answer(plan({ sql: "", unanswerable: { missing: "rainfall", nearest: "When did prices spike?" } }))],
      [],
    );
    const run = await askQuestion("Does rainfall explain it?", context, deps);
    expect(run.status).toBe("unanswerable");
    expect(runs).toEqual([]);
  });

  it("answers across two tables and says what the join leaves out", async () => {
    const joined = 'SELECT p."district", avg(p."price") FROM "prices" p JOIN "people" o ON p."district" = o."province" GROUP BY 1';
    const { deps, bodies } = scripted([answer(plan({ sql: joined, tables: ["prices", "people"] }))], [ok]);
    const run = await askQuestion("Average price by district with population?", {
      ...context,
      tables: [...context.tables, { name: "people", columns: [{ name: "province", type: "VARCHAR" }] }],
      join: { left_table: "prices", left_column: "district", right_table: "people", right_column: "province" },
      joinStats: {
        key: { left_table: "prices", left_column: "district", right_table: "people", right_column: "province" },
        leftRows: 9,
        leftUnmatched: 1,
        rightRows: 5,
        rightUnmatched: 2,
      },
    }, deps);
    expect(run.status).toBe("answered");
    expect(run.tablesUsed).toEqual(["prices", "people"]);
    expect(run.steps.find(({ n }) => n === "4")?.detail).toContain("from prices joined with people");
    expect(JSON.parse(bodies[0]).join).toMatchObject({ left_column: "district", right_column: "province" });
    expect(run.checks.find(({ label }) => label === "The join leaves rows out")?.detail).toContain(
      "1 of 9 rows in prices and 2 of 5 in people have no match",
    );
  });

  it("flags an answer that uses a column whose meaning is unconfirmed", async () => {
    const { deps } = scripted([answer(plan())], [ok]);
    const run = await askQuestion("q", { ...context, unconfirmed: ["price", "unit"] }, deps);
    expect(run.checks.find(({ label }) => label === "Unconfirmed column meaning")?.detail).toContain("Uses price,");
  });

  it("shows the server's refusal word for word", async () => {
    const { deps } = scripted([{ ok: false, error: "Daily limit reached: 25 model requests a day." }], []);
    const run = await askQuestion("q", context, deps);
    expect(run.status).toBe("failed");
    expect(run.steps[0]).toMatchObject({ status: "critical", detail: "Daily limit reached: 25 model requests a day." });
    expect(run.sent).toHaveLength(1);
  });
});
