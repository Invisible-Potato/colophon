import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { deflateSync } from "node:zlib";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { startNodeEngine } from "../test/node-duckdb";
import { replayLink } from "./agent/replay";
import { askQuestion, type AgentRun, type AskContext } from "./agent/run";
import { buildCleanViewSql, type SourceColumn } from "./clean/apply";
import { detectDefects } from "./clean/detect";
import { createSqlClient, type DuckEngine } from "./duck/client";
import { describeTable } from "./duck/load";
import type { LoadedFile } from "./duck/session";
import { decodeLink, encodeLink, linkFor, MAX_INFLATED_BYTES, MAX_LINK_BYTES, nextStep, SHARE_PREFIX, type SharedLink } from "./share";
import type { Fix } from "./types";

// A link is written by whoever sends it. Everything here runs on real DuckDB, behind the real guard.
const HASH = "0123456789abcdef";
const SQL = 'SELECT "district", count(*) AS n FROM "prices" GROUP BY 1 ORDER BY 2 DESC, 1';

let engine: DuckEngine;
let columns: SourceColumn[];
let fixes: Fix[];
let values: string[];
let run: AgentRun;
let link: SharedLink;
const statements: string[] = [];

const runSql = async (sql: string) => {
  statements.push(sql);
  return { outcome: await createSqlClient(engine, () => ["prices"]).runGuarded(sql), ms: 1 };
};
const rowsInRaw = async () => Number((await engine.query("SELECT count(*) FROM prices_raw")).rows[0][0]);

function contextWith(applied: readonly Fix[]): AskContext {
  return {
    tables: [{ name: "prices", columns }],
    join: null,
    semantics: {},
    fixes: applied,
    datasetHash: HASH,
    recipeId: null,
    fixesApplied: applied.filter(({ state }) => state === "applied").length,
    sources: [{ file: "prices.csv", table: "prices", hash: HASH }],
  };
}

/** Packs any text the way encodeLink does, without its checks, as an attacker would. */
const pack = (text: string | Buffer) => `${SHARE_PREFIX}${deflateSync(text).toString("base64url")}`;
const tampered = (change: Record<string, unknown>) => pack(JSON.stringify({ ...link, ...change }));

beforeAll(async () => {
  engine = await startNodeEngine({ "dirty.csv": readFileSync("test/fixtures/dirty-prices.csv", "utf8") }, [
    "CREATE TABLE prices_raw AS SELECT * FROM read_csv('dirty.csv')",
  ]);
  columns = await describeTable(engine, "prices_raw");
  const detected = await detectDefects(createSqlClient(engine, () => ["prices_raw"]).runGuarded, "prices_raw", columns);
  fixes = detected.fixes.map((fix) => ({ ...fix, state: "applied" as const }));
  await engine.query(buildCleanViewSql("prices", columns, fixes));
  const seen = new Set<string>();
  for (const { name } of columns) {
    for (const [value] of (await engine.query(`SELECT DISTINCT CAST("${name}" AS VARCHAR) FROM prices_raw`)).rows) {
      if (value !== null && String(value).trim().length > 1) seen.add(String(value).trim());
    }
  }
  values = [...seen];
  run = await askQuestion("How many rows has each district?", contextWith(fixes), {
    post: async () => ({
      ok: true,
      reply: {
        understanding: "Count rows by district",
        plan: ["Group by district", "Count"],
        sql: SQL,
        tables: ["prices"],
        chart: { mark: "bar", x: "district", y: "n", rationale: "compare" },
        clarify: null,
        unanswerable: null,
      },
      model: "test-model",
      tokens: 10,
      ms: 1,
      promptVersion: "plan-v3",
      remaining: 1,
    }),
    run: runSql,
  });
  const made = await linkFor(run);
  if (!made.ok) throw new Error(made.reason);
  link = (await decodeLink(made.fragment)) as SharedLink;
}, 60_000);

describe("a link made from an answer", () => {
  it("comes back as it was made, and computes the same answer without asking the model", async () => {
    expect(link).toMatchObject({ question: run.question, sql: SQL, plan: run.analysis?.plan, bundled: false });
    const network = vi.spyOn(globalThis, "fetch");
    const again = await replayLink(link, contextWith(fixes), { run: runSql });
    expect(again.status).toBe("answered");
    expect(again.shared).toEqual({ matches: true, leftOut: 0 });
    expect(again.answer?.text).toBe(run.answer?.text);
    expect(again.chart).not.toBeNull();
    expect(again.sent).toEqual([]);
    expect(network).not.toHaveBeenCalled();
    network.mockRestore();
  });

  it("holds no value from the data: no figure, no chart data and no evidence for a fix", () => {
    const json = JSON.stringify({ ...link, resultHash: "", at: "", data: [] });
    expect(values.length).toBeGreaterThan(20);
    for (const value of values) expect(json, `the link contains ${JSON.stringify(value)}`).not.toContain(value);
    expect(json).not.toContain(String(run.answer?.text));
    expect(Object.keys(link).sort()).toEqual(["at", "bundled", "chart", "data", "fixes", "plan", "question", "resultHash", "sql", "v"]);
  });

  it("says so when the same SQL gives another result", async () => {
    const other = await replayLink({ ...link, resultHash: "0".repeat(64) }, contextWith(fixes), { run: runSql });
    expect(other.status).toBe("answered");
    expect(other.shared?.matches).toBe(false);
  });

  it("is refused in one sentence when the answer cannot fit or hides characters", async () => {
    const noise = randomBytes(14_000).toString("base64");
    expect(await encodeLink({ ...link, sql: noise })).toBeNull();
    expect((await linkFor({ ...run, question: "Average \u202Eecirp" })).ok).toBe(false);
  });
});

describe("a hostile link is refused before anything runs", () => {
  it("control: the attack helper makes links that open when nothing is wrong", async () => {
    expect(await decodeLink(tampered({}))).toEqual(link);
  });

  it("a small link that unpacks into a huge one", async () => {
    const bomb = pack(Buffer.alloc(5 * 1024 * 1024, " "));
    expect(bomb.length).toBeLessThan(MAX_LINK_BYTES);
    expect(await decodeLink(bomb)).toBeNull();
    // Valid in every way but its size.
    const padded = pack(JSON.stringify(link) + " ".repeat(MAX_INFLATED_BYTES));
    expect(await decodeLink(padded)).toBeNull();
  });

  it.each([
    ["another version", { v: 2 }],
    ["an unknown key", { html: "<b>hi</b>" }],
    ["rows", { result: { columns: [], rows: [[1]] } }],
    ["a fix written as SQL", { fixes: [{ id: "x", sql: "DROP TABLE prices" }] }],
    ["a fix nobody defined", { fixes: ["drop-table:prices"] }],
    ["an address to load from", { data: [{ file: "x.csv", table: "x", hash: HASH, url: "https://example.com/x.csv" }] }],
    ["a third table", { data: Array.from({ length: 3 }, () => ({ file: "x.csv", table: "x", hash: HASH })) }],
    ["SQL that reads one way and runs another", { sql: "SELECT 1 /*\u202E*/" }],
    ["a question with hidden characters", { question: "Average\u0000 price" }],
    ["no SQL", { sql: "" }],
    ["very long SQL", { sql: "x".repeat(20_001) }],
  ])("%s", async (_name, change) => {
    expect(await decodeLink(tampered(change))).toBeNull();
  });

  it("text that is not a link at all", async () => {
    const good = await encodeLink(link);
    const encoded = String(good).slice(SHARE_PREFIX.length);
    for (const bad of ["", "#", "#share=", "#share=%3Cscript%3E", "#share=AAAA", `#other=${encoded}`, `${good}!`, String(good).slice(0, -8), `${SHARE_PREFIX}${"A".repeat(20_000)}`]) {
      expect(await decodeLink(bad), bad.slice(0, 40)).toBeNull();
    }
    expect(await decodeLink(pack("null"))).toBeNull();
    expect(await decodeLink(pack("[".repeat(100_000)))).toBeNull();
    expect(await decodeLink(pack(Buffer.from([0xff, 0xfe])))).toBeNull();
    expect(await decodeLink(pack('{"__proto__":{"v":1}}'))).toBeNull();
  });
});

describe("a well-formed link still cannot run anything but a SELECT on the loaded table", () => {
  it.each([
    "DROP TABLE prices_raw",
    "SELECT 1; DROP TABLE prices_raw",
    'SELECT * FROM "prices_raw"',
    "SELECT * FROM read_csv('https://example.com/x.csv')",
    "SELECT * FROM 'dirty.csv'",
    "SELECT * FROM duckdb_settings()",
    "SELECT getenv('PATH')",
    "COPY prices TO 'out.csv'",
    "SELECT * FROM query('DROP TABLE prices_raw')",
    "SET enable_external_access = true",
  ])("%s", async (sql) => {
    const before = await rowsInRaw();
    const opened = await decodeLink(tampered({ sql }));
    expect(opened).not.toBeNull();
    const result = await replayLink(opened as SharedLink, contextWith(fixes), { run: runSql });
    expect(result.status).toBe("failed");
    expect(result.attempts).toHaveLength(1);
    expect(result.attempts[0].status).toBe("refused");
    expect(result.analysis).toBeNull();
    expect(await rowsInRaw()).toBe(before);
  });
});

describe("what a link asks for before it runs", () => {
  const fileWith = (change: Partial<LoadedFile> = {}, states: Fix[] = fixes) =>
    ({ fileName: "prices.csv", origin: "file", tableName: "prices", datasetHash: HASH, cleaning: { fixes: states, updating: false }, second: null, ...change }) as LoadedFile;

  it("runs only on a file with the same bytes and the same fixes", () => {
    expect(nextStep(link, fileWith())).toEqual({ step: "run", leftOut: 0 });
    expect(nextStep(link, null)).toMatchObject({ step: "open-file", bundled: false });
    expect(nextStep(link, fileWith({ datasetHash: "f".repeat(16) }))).toMatchObject({ step: "open-file" });
    expect(nextStep(link, fileWith({ datasetHash: null }))).toMatchObject({ step: "open-file" });
    expect(nextStep(link, fileWith({ tableName: "copy" }))).toMatchObject({ step: "rename" });
    expect(nextStep({ ...link, bundled: true }, fileWith({ datasetHash: "f".repeat(16), origin: "bundled" }))).toMatchObject({ step: "changed" });
  });

  it("never applies a fix by itself, and names what would change", () => {
    const [on, ...rest] = fixes;
    const step = nextStep({ ...link, fixes: rest.map(({ id }) => id) }, fileWith({}, [on, ...rest.map((fix) => ({ ...fix, state: "undone" as const }))]));
    expect(step).toEqual({ step: "fixes", use: rest.map((fix) => ({ ...fix, state: "undone" })), stop: [on] });
  });

  it("counts a fix this file does not have, rather than inventing it", () => {
    expect(nextStep({ ...link, fixes: [...link.fixes, "trailing-space:nowhere"] }, fileWith())).toEqual({ step: "run", leftOut: 1 });
  });

  it("asks for the second file, by its bytes", () => {
    const two = { ...link, data: [...link.data, { file: "people.csv", table: "people", hash: "a".repeat(16) }] };
    const second = { status: "ready", tableName: "people", datasetHash: "a".repeat(16) } as LoadedFile["second"];
    expect(nextStep(two, fileWith())).toEqual({ step: "open-second", file: "people.csv" });
    expect(nextStep(two, fileWith({ second }))).toEqual({ step: "run", leftOut: 0 });
    expect(nextStep(two, fileWith({ second: { ...second!, datasetHash: "b".repeat(16) } }))).toMatchObject({ step: "open-second" });
  });
});
