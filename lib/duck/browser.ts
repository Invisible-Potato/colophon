import * as duckdb from "@duckdb/duckdb-wasm";
import { Table, type RecordBatch } from "apache-arrow";
import type { ResultTable } from "../types";
import { toResultTable } from "./arrow";
import { hardenEngine, type DuckEngine } from "./client";
import {
  BROWSER_EXTENSIONS,
  DUCKDB_ENGINE_VERSION,
  ENGINE_FILE_PATH,
  ENGINE_QUERY_CONFIG,
  ENGINE_START_QUIET_MS,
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

type StartWatch = {
  /** Rejects when the start fails or goes quiet. */
  signal: Promise<never>;
  alive: () => void;
  fail: (reason: string) => void;
  end: () => void;
};

/** The library drops its pending requests when a worker fails, so without this a failed start never ends. */
function watchStart(quietMs: number): StartWatch {
  const { signal, halt } = haltSignal();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => halt(new Error(`Nothing happened for ${quietMs / 1000} seconds.`)), quietMs);
  };
  alive();
  return { signal, alive, fail: (reason) => halt(new Error(reason)), end: () => clearTimeout(timer) };
}

async function startRuntime(watch: StartWatch, onWorker: (worker: Worker) => void): Promise<Runtime> {
  const base = `${window.location.origin}${ENGINE_FILE_PATH}`;
  const bundle = await duckdb.selectBundle({
    mvp: { mainModule: `${base}/duckdb-mvp.wasm`, mainWorker: `${base}/duckdb-browser-mvp.worker.js` },
    eh: { mainModule: `${base}/duckdb-eh.wasm`, mainWorker: `${base}/duckdb-browser-eh.worker.js` },
  });
  if (!bundle.mainWorker) throw new Error("No DuckDB worker is available for this browser.");

  const worker = new Worker(bundle.mainWorker);
  onWorker(worker);
  worker.addEventListener("error", () => watch.fail("Its worker did not load."));
  // The worker never reports a main module it could not fetch, so ask here too. Not from the cache: the worker is
  // filling it.
  void fetch(bundle.mainModule, { method: "HEAD", cache: "no-store" }).then(
    (response) => {
      if (!response.ok) watch.fail(`Its main file was not found (HTTP ${response.status}).`);
    },
    () => watch.fail("Its main file could not be downloaded."),
  );
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await db.instantiate(bundle.mainModule, null, watch.alive);
  watch.alive();
  await db.open({
    allowUnsignedExtensions: false,
    query: ENGINE_QUERY_CONFIG,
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
  let runtime: Runtime;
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

  const prepare = async (watch: StartWatch) => {
    const origin = window.location.origin;
    const query = async (sql: string) => {
      const result = await run(sql);
      watch.alive();
      return result;
    };
    await hardenEngine(
      { query },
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

  /** Starts a worker and locks it down. A start that fails or goes quiet is thrown away and tried once more. */
  const start = async () => {
    for (const [attempt, quietMs] of ENGINE_START_QUIET_MS.entries()) {
      const startedIn = (generation += 1);
      current.halt(new Error(RESTARTED));
      current = haltSignal();
      queue = Promise.resolve();
      const watch = watchStart(quietMs);
      let worker: Worker | undefined;
      const boot = async () => {
        const started = await startRuntime(watch, (created) => {
          worker = created;
        });
        if (startedIn !== generation) return;
        runtime = started;
        await prepare(watch);
      };
      try {
        await Promise.race([boot(), watch.signal]);
        return;
      } catch (error) {
        worker?.terminate();
        if (attempt < ENGINE_START_QUIET_MS.length - 1) continue;
        const cause = error instanceof Error ? error.message : String(error);
        throw new Error(`The query engine could not start. Check your connection, then open the file again. ${cause}`);
      } finally {
        watch.end();
      }
    }
  };

  await start();

  const registerFile = async (path: string, file: File) => {
    await runtime.db.registerFileHandle(path, file, duckdb.DuckDBDataProtocol.BROWSER_FILEREADER, true);
  };
  const dropFile = async (path: string) => {
    await runtime.db.dropFile(path);
  };

  const rebuild = async () => {
    runtime.worker.terminate();
    await start();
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
