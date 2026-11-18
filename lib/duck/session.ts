import type { ColumnMeta } from "../types";
import type { BrowserEngine } from "./browser";
import { createSqlClient, type GuardedResult } from "./client";
import {
  createTables,
  describeTable,
  detectFormat,
  dropTables,
  localFilePath,
  profileSql,
  readProfile,
  tableNameFromFile,
  type FileFormat,
} from "./load";

export type LoadedFile = {
  fileName: string;
  fileBytes: number;
  tableName: string;
  rows: number | null;
  columns: ColumnMeta[];
  loadMs: number;
  engineVersion: string;
};

export const LOAD_STAGES = ["Starting the engine", "Reading the file", "Profiling columns"] as const;

export type DataSession =
  | { status: "idle" }
  | { status: "loading"; fileName: string; stage: number }
  | { status: "ready"; file: LoadedFile }
  | { status: "error"; fileName: string; message: string };

type Current = { file: File; path: string; format: FileFormat; table: string };

const IDLE: DataSession = { status: "idle" };

let session: DataSession = IDLE;
let enginePromise: Promise<BrowserEngine> | null = null;
let current: Current | null = null;
let loadNumber = 0;
const listeners = new Set<() => void>();

function publish(next: DataSession) {
  session = next;
  listeners.forEach((listener) => listener());
}

export const getDataSession = () => session;
export const getServerDataSession = () => IDLE;

export function subscribeToDataSession(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getEngine() {
  enginePromise ??= import("./browser")
    .then(({ createBrowserEngine }) =>
      createBrowserEngine(async (engine) => {
        if (!current) return;
        await engine.registerFile(current.path, current.file);
        await createTables(engine, current.table, current.path, current.format);
      }),
    )
    .catch((error) => {
      enginePromise = null;
      throw error;
    });
  return enginePromise;
}

const client = (engine: BrowserEngine) =>
  createSqlClient(engine, () => (current ? [current.table] : []));

async function clearCurrent(engine: BrowserEngine) {
  if (!current) return;
  const previous = current;
  current = null;
  await dropTables(engine, previous.table, previous.format);
  await engine.dropFile(previous.path);
}

export async function loadFile(file: File) {
  const load = ++loadNumber;
  const isStale = () => load !== loadNumber;
  const format = detectFormat(file.name);
  if (!format) {
    publish({
      status: "error",
      fileName: file.name,
      message: "This file type is not supported. Use CSV, TSV, JSON or Parquet.",
    });
    return;
  }

  const startedAt = performance.now();
  publish({ status: "loading", fileName: file.name, stage: 0 });
  try {
    const engine = await getEngine();
    if (isStale()) return;
    publish({ status: "loading", fileName: file.name, stage: 1 });
    await clearCurrent(engine);

    const table = tableNameFromFile(file.name);
    const path = localFilePath(`file-${load}`, format);
    await engine.registerFile(path, file);
    current = { file, path, format, table };
    await createTables(engine, table, path, format);
    const described = await describeTable(engine, table);
    if (isStale()) return;

    publish({ status: "loading", fileName: file.name, stage: 2 });
    const outcome = await client(engine).runGuarded(profileSql(table, described));
    if (isStale()) return;
    const profile = readProfile(outcome, described);

    publish({
      status: "ready",
      file: {
        fileName: file.name,
        fileBytes: file.size,
        tableName: table,
        rows: profile.rows,
        columns: profile.columns,
        loadMs: Math.round(performance.now() - startedAt),
        engineVersion: engine.version,
      },
    });
  } catch (error) {
    if (isStale()) return;
    const engine = await enginePromise?.catch(() => null);
    if (engine) await clearCurrent(engine).catch(() => undefined);
    publish({
      status: "error",
      fileName: file.name,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

export async function removeLoadedFile() {
  loadNumber += 1;
  publish(IDLE);
  const engine = await enginePromise?.catch(() => null);
  if (engine) await clearCurrent(engine).catch(() => undefined);
}

export type TimedResult = { outcome: GuardedResult; ms: number };

export async function runSql(sql: string): Promise<TimedResult> {
  const startedAt = performance.now();
  const outcome = await client(await getEngine()).runGuarded(sql);
  return { outcome, ms: Math.round(performance.now() - startedAt) };
}
