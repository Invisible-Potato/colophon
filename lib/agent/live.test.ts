import { existsSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { startNodeEngine } from "../../test/node-duckdb";
import { createSqlClient, type DuckEngine } from "../duck/client";
import { describeTable } from "../duck/load";
import { namesWithModel, planWithModel, type ModelOutcome } from "../server/model";
import { buildNamesPayload, buildPlanPayload, buildRepairPayload, type PayloadContext } from "./payload";
import type { PlanReply } from "./schema";

// Calls the real model, so it spends free-tier quota: about three requests a run.
// It only runs through `npm run test:live`, which sets COLOPHON_LIVE, and never in CI.
const live = process.env.COLOPHON_LIVE === "1" || process.env.npm_lifecycle_event === "test:live";

function loadEnvFile() {
  if (!existsSync(".env.local")) return;
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^"|"$/g, "");
  }
}

/** The free tier answers 503 when it is busy. Wait and try again, a few times. */
async function patiently<T>(call: () => Promise<ModelOutcome<T>>): Promise<ModelOutcome<T>> {
  let outcome = await call();
  for (let attempt = 1; attempt <= 3 && !outcome.ok && outcome.status === 503; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20_000));
    outcome = await call();
  }
  return outcome;
}
const plan = (body: string): Promise<ModelOutcome<PlanReply>> => patiently(() => planWithModel(body));

let engine: DuckEngine;
let columns: { name: string; type: string }[];
let runGuarded: ReturnType<typeof createSqlClient>["runGuarded"];
const prices = (): PayloadContext => ({ tables: [{ name: "prices", columns }], join: null, semantics: {} });

describe.runIf(live)("the real model", () => {
  beforeAll(async () => {
    loadEnvFile();
    engine = await startNodeEngine({ "dirty.csv": readFileSync("test/fixtures/dirty-prices.csv", "utf8") }, [
      "CREATE TABLE prices AS SELECT * FROM read_csv('dirty.csv')",
    ]);
    columns = await describeTable(engine, "prices");
    ({ runGuarded } = createSqlClient(engine, () => ["prices"]));
  }, 60_000);

  it("plans SQL that passes the guard and runs", async () => {
    const started = Date.now();
    const outcome = await plan(buildPlanPayload("How many rows are there for each district?", prices()));
    console.log(`[phase 3] live plan: ${Date.now() - started} ms, ${outcome.ok ? `${outcome.tokens} tokens` : outcome.message}`);
    if (!outcome.ok) throw new Error(outcome.message);
    const result = await runGuarded(outcome.reply.sql);
    console.log(`[phase 3] live plan SQL: ${result.status}`);
    expect(result.status).toBe("ok");
  }, 600_000);

  it("gives other names for what a search did not find, in the order asked", async () => {
    const lookedFor = [
      { table: "prices", column: "district", text: ["lungsod ng maynila"] },
      { table: "prices", column: "unit", text: ["kilo"] },
    ];
    const outcome = await patiently(() => namesWithModel(buildNamesPayload("How many kilo prices are there in Lungsod ng Maynila?", prices(), lookedFor)));
    if (!outcome.ok) throw new Error(outcome.message);
    console.log(`[names] ${outcome.tokens} tokens: ${JSON.stringify(outcome.reply.found)}`);
    expect(outcome.reply.found).toHaveLength(2);
    expect(outcome.reply.found[0].other_names.join(" ")).toContain("Manila");
    expect(outcome.reply.found[1].other_names.map((name) => name.toLowerCase())).toContain("kg");
  }, 600_000);

  it("repairs a real engine error into SQL that runs", async () => {
    const broken = 'SELECT "region_name", count(*) AS n FROM prices GROUP BY 1';
    const failure = await runGuarded(broken);
    if (failure.status !== "failed") throw new Error(`Expected an engine error, got ${failure.status}`);

    const started = Date.now();
    const body = buildRepairPayload("How many rows are there for each district?", prices(), {
      sql: broken,
      error: failure.error,
      attempt: 1,
    });
    const outcome = await plan(body);
    console.log(`[phase 3] live repair: ${Date.now() - started} ms, ${outcome.ok ? `${outcome.tokens} tokens` : outcome.message}`);
    if (!outcome.ok) throw new Error(outcome.message);
    expect(outcome.reply.sql).not.toContain("region_name");
    const result = await runGuarded(outcome.reply.sql);
    console.log(`[phase 3] live repaired SQL: ${result.status}`);
    expect(result.status).toBe("ok");
  }, 600_000);
});
