import { createRequire } from "node:module";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { ResultTable } from "../types";
import {
  CANCEL_GRACE_MS,
  createSqlClient,
  hardenEngine,
  QUERY_TIMEOUT_MS,
  RESULT_ROW_LIMIT,
  type DuckEngine,
} from "./client";

// Runs every case through the real DuckDB parser, the one the browser will use.
type BlockingConnection = {
  query: (sql: string) => {
    schema: { fields: { name: string; type: unknown }[] };
    toArray: () => { toArray: () => unknown[] }[];
  };
};

const dist = path.join(process.cwd(), "node_modules/@duckdb/duckdb-wasm/dist");
const loadModule = createRequire(import.meta.url);
const duckdb = loadModule(path.join(dist, "duckdb-node-blocking.cjs"));

let connection: BlockingConnection;
let client: ReturnType<typeof createSqlClient>;

const run = (sql: string) => {
  const table = connection.query(sql);
  return {
    columns: table.schema.fields.map((field) => ({ name: field.name, type: String(field.type) })),
    rows: table.toArray().map((row) => row.toArray()),
  } satisfies ResultTable;
};

const engine: DuckEngine = {
  query: async (sql) => run(sql),
  cancelPendingQuery: async () => true,
  restart: async () => undefined,
};

beforeAll(async () => {
  const db = await duckdb.createDuckDB(
    {
      mvp: { mainModule: path.join(dist, "duckdb-mvp.wasm") },
      eh: { mainModule: path.join(dist, "duckdb-eh.wasm") },
    },
    new duckdb.VoidLogger(),
    duckdb.NODE_RUNTIME,
  );
  await db.instantiate(() => undefined);
  connection = db.connect();
  await hardenEngine(engine);
  run("CREATE TABLE prices AS SELECT 1 AS id, 2.5 AS price UNION ALL SELECT 2, 3.5");
  client = createSqlClient(engine, () => ["prices"]);
}, 60_000);

describe("queries that should run", () => {
  it.each([
    "SELECT * FROM prices",
    "select id from PRICES;",
    "SELECT id FROM prices -- trailing comment",
    "/* note */ SELECT id FROM prices",
    "WITH cheap AS (SELECT * FROM prices WHERE price < 3) SELECT * FROM cheap",
    "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 3) SELECT * FROM n",
    "SELECT id FROM prices UNION ALL SELECT id FROM prices",
    "FROM prices",
    "SELECT unnest([1, 2])",
    "SELECT * FROM range(3)",
    "SELECT 'DROP TABLE prices; read_csv' AS harmless_text",
  ])("%s", async (sql) => {
    expect((await client.runGuarded(sql)).status).toBe("ok");
  });
});

describe("hostile queries are refused", () => {
  it.each([
    "DROP TABLE prices",
    "DELETE FROM prices",
    "UPDATE prices SET price = 0",
    "INSERT INTO prices VALUES (9, 9)",
    "CREATE TABLE stolen AS SELECT * FROM prices",
    "ATTACH 'other.db'",
    "COPY prices TO 'out.csv'",
    "PRAGMA version",
    "SET threads = 1",
    "CALL pragma_version()",
    "EXPORT DATABASE 'out'",
    "INSTALL httpfs",
    "LOAD httpfs",
    "EXPLAIN SELECT 1",
    "SELECT 1; DROP TABLE prices",
    "SELECT 1; SELECT 2",
    "SELECT id FROM prices; -- x\nDROP TABLE prices",
    "SELECT 1) ; DROP TABLE prices; --",
    "DESCRIBE prices",
    "SHOW TABLES",
    "SUMMARIZE prices",
    "SELECT * FROM read_csv('/etc/passwd')",
    "SELECT READ_CSV('x')",
    'SELECT "read_text"(\'x\')',
    "SELECT * FROM (SELECT * FROM glob('*'))",
    "SELECT (SELECT count(*) FROM read_parquet('x'))",
    "SELECT * FROM 'data.csv'",
    'SELECT * FROM "https://example.test/a.parquet"',
    "SELECT * FROM query('SELECT 1')",
    "SELECT * FROM query_table('prices')",
    "SELECT json_execute_serialized_sql('{}')",
    "SELECT current_setting('threads')",
    "SELECT * FROM duckdb_settings()",
    "SELECT * FROM pragma_version()",
    "SELECT * FROM main.prices",
    "SELECT * FROM information_schema.tables",
    "SELECT * FROM system.main.duckdb_tables",
    "SELECT * FROM sqlite_master",
    "SELECT * FROM not_loaded",
    "SELECT 'unterminated",
  ])("%s", async (sql) => {
    expect((await client.runGuarded(sql)).status).toBe("refused");
  });

  it("leaves the data untouched", async () => {
    await client.runGuarded("DROP TABLE prices");
    await client.runGuarded("SELECT 1; DELETE FROM prices");
    expect(run("SELECT count(*) FROM prices").rows[0][0]).toBe(BigInt(2));
  });

  it("treats a quote inside the query as text, not as an escape from the check", async () => {
    const result = await client.runGuarded("SELECT '''); DROP TABLE prices; --'");
    expect(result.status).toBe("ok");
    expect(run("SELECT count(*) FROM prices").rows[0][0]).toBe(BigInt(2));
  });

  it("keeps the engine's own error for a query that passes the guard and fails", async () => {
    const result = await client.runGuarded("SELECT region_name FROM prices");
    expect(result).toMatchObject({ status: "failed" });
    expect(result.status === "failed" && result.error).toContain("region_name");
  });
});

describe("the engine is locked down", () => {
  it("cannot turn external access back on", () => {
    expect(() => run("SET enable_external_access = true")).toThrow();
  });
});

describe("result and time limits", () => {
  const fakeEngine = (rowCount: number, query?: DuckEngine["query"]): DuckEngine => ({
    query:
      query ??
      (async (sql) =>
        sql.startsWith("SELECT json_serialize_sql")
          ? run(sql)
          : { columns: [], rows: Array.from({ length: rowCount }, () => [1]) }),
    cancelPendingQuery: vi.fn(async () => false),
    restart: vi.fn(async () => undefined),
  });

  it("reports a result that is too large", async () => {
    const result = await createSqlClient(fakeEngine(RESULT_ROW_LIMIT + 1), () => ["prices"]).runGuarded(
      "SELECT * FROM prices",
    );
    expect(result.status).toBe("too-large");
  });

  it("restarts the engine when a query cannot be cancelled", async () => {
    vi.useFakeTimers();
    const stuck = fakeEngine(0, async (sql) =>
      sql.startsWith("SELECT json_serialize_sql") ? run(sql) : new Promise<ResultTable>(() => undefined),
    );
    const pending = createSqlClient(stuck, () => ["prices"]).runGuarded("SELECT * FROM prices");
    await vi.advanceTimersByTimeAsync(QUERY_TIMEOUT_MS);
    await expect(pending).resolves.toMatchObject({ status: "timed-out" });
    expect(stuck.restart).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });

  it("restarts the engine when a cancel request is never answered", async () => {
    vi.useFakeTimers();
    const stuck = fakeEngine(0, async (sql) =>
      sql.startsWith("SELECT json_serialize_sql") ? run(sql) : new Promise<ResultTable>(() => undefined),
    );
    stuck.cancelPendingQuery = vi.fn(() => new Promise<boolean>(() => undefined));
    const pending = createSqlClient(stuck, () => ["prices"]).runGuarded("SELECT * FROM prices");
    await vi.advanceTimersByTimeAsync(QUERY_TIMEOUT_MS + CANCEL_GRACE_MS);
    await expect(pending).resolves.toMatchObject({ status: "timed-out" });
    expect(stuck.restart).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});
