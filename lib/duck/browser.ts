import * as duckdb from "@duckdb/duckdb-wasm";
import { Table, type RecordBatch } from "apache-arrow";
import type { ResultTable } from "../types";
import { toResultTable } from "./arrow";
import { hardenEngine, type DuckEngine } from "./client";
import {
  BROWSER_EXTENSIONS,
  DUCKDB_ENGINE_VERSION,
  ENGINE_FILE_PATH,
  EXTENSION_REPOSITORY_PATH,
  LOCAL_FILE_DIRECTORY,
} from "./config";

export type BrowserEngine = DuckEngine & {
  version: string;
  registerFile: (path: string, file: File) => Promise<void>;
  dropFile: (path: string) => Promise<void>;
};

type Runtime = { worker: Worker; db: duckdb.AsyncDuckDB; connection: duckdb.AsyncDuckDBConnection };

const RESTARTED = "The engine restarted before this query finished.";

async function startRuntime(): Promise<Runtime> {
  const base = `${window.location.origin}${ENGINE_FILE_PATH}`;
  const bundle = await duckdb.selectBundle({
    mvp: { mainModule: `${base}/duckdb-mvp.wasm`, mainWorker: `${base}/duckdb-browser-mvp.worker.js` },
    eh: { mainModule: `${base}/duckdb-eh.wasm`, mainWorker: `${base}/duckdb-browser-eh.worker.js` },
  });
  if (!bundle.mainWorker) throw new Error("No DuckDB worker is available for this browser.");

  const worker = new Worker(bundle.mainWorker);
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await db.instantiate(bundle.mainModule);
  await db.open({
    allowUnsignedExtensions: false,
    query: { castDecimalToDouble: true, castTimestampToDate: true },
  });
  return { worker, db, connection: await db.connect() };
}

function haltSignal() {
  let halt: (reason: Error) => void = () => undefined;
  const signal = new Promise<never>((_, reject) => {
    halt = reject;
  });
  signal.catch(() => undefined);
  return { signal, halt };
}

/** Starts a locked-down engine. `onRestart` restores tables after a stuck query. */
export async function createBrowserEngine(
  onRestart: (engine: BrowserEngine) => Promise<void>,
): Promise<BrowserEngine> {
  let runtime = await startRuntime();
  let queue: Promise<unknown> = Promise.resolve();
  let generation = 0;
  let current = haltSignal();
  // Outside callers wait here, so nothing reaches a new worker before it is locked down.
  let ready: Promise<void> = Promise.resolve();

  const read = async (sql: string): Promise<ResultTable> => {
    const reader = await runtime.connection.send(sql);
    const batches = (await reader.readAll()) as unknown as RecordBatch[];
    return toResultTable(new Table(reader.schema, batches));
  };

  const run = (sql: string) => {
    const startedIn = generation;
    const result = queue.then(() => {
      if (startedIn !== generation) throw new Error(RESTARTED);
      return Promise.race([read(sql), current.signal]);
    });
    queue = result.catch(() => undefined);
    return result;
  };

  const prepare = async () => {
    const origin = window.location.origin;
    await hardenEngine(
      { query: run },
      {
        extensionRepository: `${origin}${EXTENSION_REPOSITORY_PATH}`,
        extensions: BROWSER_EXTENSIONS,
        allowedDirectory: LOCAL_FILE_DIRECTORY,
      },
    );
    const version = String((await run("SELECT library_version FROM pragma_version()")).rows[0]?.[0]);
    if (version !== DUCKDB_ENGINE_VERSION) {
      throw new Error(`Expected DuckDB ${DUCKDB_ENGINE_VERSION}, found ${version}.`);
    }
  };

  await prepare();

  const registerFile = async (path: string, file: File) => {
    await runtime.db.registerFileHandle(path, file, duckdb.DuckDBDataProtocol.BROWSER_FILEREADER, true);
  };
  const dropFile = async (path: string) => {
    await runtime.db.dropFile(path);
  };

  const rebuild = async () => {
    generation += 1;
    current.halt(new Error(RESTARTED));
    current = haltSignal();
    await runtime.worker.terminate();
    runtime = await startRuntime();
    queue = Promise.resolve();
    await prepare();
    await onRestart({ ...engine, query: run, registerFile, dropFile });
  };

  const engine: BrowserEngine = {
    version: DUCKDB_ENGINE_VERSION,
    query: (sql) => ready.then(() => run(sql)),
    cancelPendingQuery: () => runtime.connection.cancelSent(),
    restart: () => {
      ready = ready.catch(() => undefined).then(rebuild);
      return ready;
    },
    registerFile: (path, file) => ready.then(() => registerFile(path, file)),
    dropFile: (path) => ready.then(() => dropFile(path)),
  };
  return engine;
}
