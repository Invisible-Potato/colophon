import { createRequire } from "node:module";
import path from "node:path";
import type { Table } from "apache-arrow";
import { toResultTable } from "../lib/duck/arrow";
import { hardenEngine, type DuckEngine } from "../lib/duck/client";
import { ENGINE_QUERY_CONFIG } from "../lib/duck/config";

const dist = path.join(process.cwd(), "node_modules/@duckdb/duckdb-wasm/dist");
const duckdb = createRequire(import.meta.url)(path.join(dist, "duckdb-node-blocking.cjs"));

/** A real DuckDB under Node. `files` are read by `setup`, before the engine is locked. */
export async function startNodeEngine(files: Record<string, string>, setup: readonly string[]) {
  const db = await duckdb.createDuckDB(
    {
      mvp: { mainModule: path.join(dist, "duckdb-mvp.wasm") },
      eh: { mainModule: path.join(dist, "duckdb-eh.wasm") },
    },
    new duckdb.VoidLogger(),
    duckdb.NODE_RUNTIME,
  );
  await db.instantiate(() => undefined);
  // The browser's settings, so a cell reads the same here as on the page.
  db.open({ query: ENGINE_QUERY_CONFIG });
  for (const [name, text] of Object.entries(files)) db.registerFileText(name, text);
  const connection = db.connect() as { query: (sql: string) => Table };
  const engine: DuckEngine = {
    query: async (sql) => toResultTable(connection.query(sql)),
    cancelPendingQuery: async () => true,
    restart: async () => undefined,
  };
  for (const sql of setup) await engine.query(sql);
  await hardenEngine(engine);
  return engine;
}
