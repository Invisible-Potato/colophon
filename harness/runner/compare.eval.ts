import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, it } from "vitest";

/**
 * Asks Nexora the comparison's questions through Nexora's own code: its file profile, its request, its SQL engine
 * and its cleaning. The files are downloaded by `harness/compare.py fetch` into a folder git ignores, so the shapes
 * below are only what this runner needs from them. Started by compare.py, never by npm test.
 *
 * Two things are changed from outside, both in `fetch`: the model's name, when the comparison asks both tools with
 * the same one, and patience when the service is busy. The request it builds is sent as it built it.
 */
type Cell = string | number | boolean | null;
type Row = Record<string, Cell>;
type Op = { kind: string };
type Dataset = { rows: Row[]; columns: string[]; diagnostics: { rule: string; column?: string; fix?: { op: Op; manual?: boolean } }[] };
type Result = { columns: string[]; rows: Row[]; error?: string };
type Reference = {
  profileDataset: (raw: object) => Dataset;
  applyCleanOp: (rows: Row[], op: Op) => Row[];
  executeSql: (sql: string, rows: Row[]) => Result;
  generateSqlFromEnglish: (key: string, dataset: Dataset, question: string) => Promise<string>;
  optimizeOrFixQuery: (key: string, dataset: Dataset, sql: string, problem: { error?: string }) => Promise<string>;
  stripSqlFences: (text: string) => string;
  chatWithData: (key: string, dataset: Dataset, question: string) => Promise<string>;
};
type Case = {
  key: string;
  id: string;
  question: string;
  file: string;
  condition: "cleaned" | "raw" | null;
  /** `sql` asks its SQL Lab, `chat` its chat, `proof` runs a query written by hand and asks nobody. */
  how: "sql" | "chat" | "proof";
  sql?: string;
};
type Job = { model: string | null; repairs: number; gapMs: number; cases: Case[]; files: Record<string, { columns: string[]; rows: (string | null)[][] }> };

const jobPath = process.env.COMPARE_JOB ?? "";
const answersPath = process.env.COMPARE_ANSWERS ?? "";
const job: Job | null = jobPath ? JSON.parse(readFileSync(jobPath, "utf8")) : null;
const RESULT_ROW_CAP = 5_000;
const WAITS = [15_000, 60_000, 300_000];

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

const done = new Set(
  answersPath && existsSync(answersPath)
    ? readFileSync(answersPath, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { key: string; notRun?: string })
        .filter(({ notRun }) => !notRun)
        .map(({ key }) => key)
    : [],
);

function modelKey() {
  if (process.env.MODEL_API_KEY) return process.env.MODEL_API_KEY;
  const line = readFileSync(".env.local", "utf8")
    .split("\n")
    .find((text) => text.startsWith("MODEL_API_KEY="));
  return line?.slice("MODEL_API_KEY=".length).trim().replace(/^"|"$/g, "") ?? "";
}

async function loadReference(): Promise<Reference> {
  const load = (name: string) => import(/* @vite-ignore */ pathToFileURL(resolve("harness/reference/lib", `${name}.ts`)).href);
  const [ai, engine, profile, clean] = await Promise.all(["ai", "sql-engine", "profile", "clean"].map(load));
  return { ...ai, ...engine, ...profile, ...clean };
}

/** What the current question has cost: every request as it was sent, the tokens, and the time spent answering. */
let sent: { body: string; ms: number; tokens: number; finish: string | null }[] = [];
let stopped: string | null = null;
let lastCall = 0;

/** Stands between its code and the service: it may rename the model, wait, and take notes. Nothing else. */
function watchFetch(model: string, gapMs: number) {
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input).replace(/models\/[^:]+:/, `models/${model}:`);
    for (let tries = 0; ; tries += 1) {
      const wait = lastCall + gapMs - Date.now();
      if (wait > 0) await sleep(wait);
      lastCall = Date.now();
      const started = Date.now();
      const response = await real(url, { ...init, signal: AbortSignal.timeout(120_000) });
      if ((response.status === 503 || response.status === 429) && tries < WAITS.length) {
        console.log(`  HTTP ${response.status}, waiting ${WAITS[tries] / 1000} s`);
        await sleep(WAITS[tries]);
        continue;
      }
      const reply = await response.clone().json().catch(() => null);
      // An outage, a spent quota or a model this key may not use is never its answer to a question, so nothing is
      // scored and the rest is left to be resumed. Found on 2026-12-30, when gemini-2.5-flash answered with a 404.
      if (!response.ok) stopped = `HTTP ${response.status}: ${reply?.error?.message ?? "no reason given"}`;
      sent.push({
        body: String(init?.body),
        ms: Date.now() - started,
        tokens: reply?.usageMetadata?.totalTokenCount ?? 0,
        finish: reply?.candidates?.[0]?.finishReason ?? null,
      });
      return response;
    }
  };
}

describe.runIf(job && answersPath)("the reference product", () => {
  let nexora: Reference;
  const datasets = new Map<string, Dataset>();
  const key = job?.model ? modelKey() : "";
  const profiled = (file: string, columns: string[], rows: Row[]) =>
    nexora.profileDataset({ id: file, name: `${file}.csv`, columns, rows, createdAt: 0, changelog: [] });

  /** Its "Auto-fix all", pressed until nothing automatic is left. Each press applies the fixes on the list, in order. */
  function autoFixAll(file: string, dataset: Dataset) {
    const applied: object[] = [];
    let current = dataset;
    for (let press = 0; press < 5; press += 1) {
      const queue = current.diagnostics.filter(({ fix }) => fix && !fix.manual);
      if (queue.length === 0) break;
      let { columns, rows } = current;
      for (const { fix, rule, column } of queue) {
        rows = nexora.applyCleanOp(rows, fix!.op);
        if (fix!.op.kind === "dropColumn") columns = columns.filter((name) => name !== column);
        applied.push({ press: press + 1, rule, column: column ?? null, op: fix!.op });
      }
      current = profiled(file, columns, rows);
    }
    writeFileSync(answersPath.replace(/answers\.jsonl$/, `autofix-${file}.json`), JSON.stringify(applied, null, 2));
    return current;
  }

  function open(file: string, condition: Case["condition"]) {
    const name = `${file}|${condition === "cleaned"}`;
    if (!datasets.has(name)) {
      const { columns, rows } = job!.files[file];
      const loaded = profiled(file, columns, rows.map((row) => Object.fromEntries(columns.map((column, at) => [column, row[at]]))));
      datasets.set(name, condition === "cleaned" ? autoFixAll(file, loaded) : loaded);
    }
    return datasets.get(name)!;
  }

  async function askSql(item: Case, dataset: Dataset) {
    const attempts: { sql: string; status: "ok" | "failed"; error: string | null }[] = [];
    let sql = item.sql ?? (await nexora.generateSqlFromEnglish(key, dataset, item.question));
    for (;;) {
      const result = nexora.executeSql(sql, dataset.rows);
      attempts.push({ sql, status: result.error ? "failed" : "ok", error: result.error ?? null });
      if (!result.error || item.how === "proof" || attempts.length > job!.repairs) return { attempts, result };
      sql = nexora.stripSqlFences(await nexora.optimizeOrFixQuery(key, dataset, sql, { error: result.error }));
    }
  }

  const write = (line: object) => appendFileSync(answersPath, `${JSON.stringify(line)}\n`);

  beforeAll(async () => {
    nexora = await loadReference();
    if (job!.model) {
      if (!key) throw new Error("MODEL_API_KEY must be set.");
      watchFetch(job!.model, job!.gapMs);
    }
  });

  for (const item of job?.cases ?? []) {
    it(item.key, async ({ skip }) => {
      if (done.has(item.key)) skip("answered in an earlier pass");
      const at = new Date().toISOString();
      const { key: caseKey, id, condition, how } = item;
      const notRun = () => {
        write({ key: caseKey, id, condition, notRun: stopped, at });
        skip(stopped ?? "");
      };
      if (stopped) notRun();
      const dataset = open(item.file, condition);
      const rowsBefore = dataset.rows.length;
      sent = [];
      const started = performance.now();
      let reply: string | null = null;
      let error: string | null = null;
      let asked: Awaited<ReturnType<typeof askSql>> | null = null;
      try {
        if (how === "chat") reply = await nexora.chatWithData(key, dataset, item.question);
        else asked = await askSql(item, dataset);
      } catch (failure) {
        error = failure instanceof Error ? failure.message : String(failure);
      }
      if (stopped) notRun();
      const result = asked?.result;
      write({
        key: caseKey,
        id,
        condition,
        how,
        status: error || result?.error ? "failed" : "answered",
        error: error ?? result?.error ?? null,
        reply,
        sql: asked?.attempts.at(-1)?.sql ?? null,
        attempts: asked?.attempts ?? [],
        result:
          result && !result.error
            ? {
                columns: result.columns,
                rows: result.rows.slice(0, RESULT_ROW_CAP).map((row) => result.columns.map((column) => row[column] ?? null)),
                total: result.rows.length,
              }
            : null,
        sent,
        rowsKept: dataset.rows.length === rowsBefore,
        ms: Math.round(sent.length > 0 ? sent.reduce((total, { ms }) => total + ms, 0) : performance.now() - started),
        tokens: sent.reduce((total, { tokens }) => total + tokens, 0),
        model: job!.model,
        at,
      });
      if (how !== "proof") console.log(`  ${caseKey}: ${error ?? result?.error ?? "answered"}`);
    });
  }
});
