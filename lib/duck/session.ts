import { buildCleanViewSql, type SourceColumn } from "../clean/apply";
import { detectDefects } from "../clean/detect";
import { hashFile, loadRecipe, replayRecipe, saveFixes } from "../clean/recipe";
import type { ColumnMeta, Fix } from "../types";
import type { BrowserEngine } from "./browser";
import { createSqlClient, type GuardedResult } from "./client";
import {
  createTables,
  describeTable,
  detectFormat,
  dropTables,
  localFilePath,
  profileSql,
  rawTableName,
  readProfile,
  tableNameFromFile,
  type FileFormat,
} from "./load";

export type Cleaning = {
  fixes: Fix[];
  /** Checks that could not finish, so a short list is not mistaken for a clean file. */
  unchecked: string[];
  rawRows: number | null;
  replayed: number;
  notReplayed: number;
  /** False when this browser would not store the choices. */
  remembered: boolean;
  /** The saved recipe these choices belong to, or null when nothing is chosen. */
  recipeId: string | null;
  updating: boolean;
  error: string | null;
};

export type LoadedFile = {
  fileName: string;
  fileBytes: number;
  tableName: string;
  /** sha-256 of the file's bytes, first 16 hex, or null when hashing failed. */
  datasetHash: string | null;
  rows: number | null;
  columns: ColumnMeta[];
  loadMs: number;
  engineVersion: string;
  cleaning: Cleaning;
};

export const LOAD_STAGES = [
  "Starting the engine",
  "Reading the file",
  "Checking for defects",
  "Profiling columns",
] as const;

export type DataSession =
  | { status: "idle" }
  | { status: "loading"; fileName: string; stage: number }
  | { status: "ready"; file: LoadedFile }
  | { status: "error"; fileName: string; message: string };

type Current = {
  file: File;
  path: string;
  format: FileFormat;
  table: string;
  rawColumns: SourceColumn[];
  datasetHash: string | null;
  /** The fixes the user has chosen. */
  fixes: Fix[];
  /** The fixes the view actually contains. */
  inView: Fix[];
  pendingUpdates: number;
};

const IDLE: DataSession = { status: "idle" };

let session: DataSession = IDLE;
let enginePromise: Promise<BrowserEngine> | null = null;
let current: Current | null = null;
let loadNumber = 0;
let updates: Promise<void> = Promise.resolve();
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

const cleanViewSql = ({ table, rawColumns }: Current, fixes: readonly Fix[]) =>
  buildCleanViewSql(table, rawColumns, fixes);

function getEngine() {
  enginePromise ??= import("./browser")
    .then(({ createBrowserEngine }) =>
      createBrowserEngine(async (engine) => {
        if (!current) return;
        await engine.registerFile(current.path, current.file);
        await createTables(engine, current.table, current.path, current.format);
        if (current.inView.some((fix) => fix.state === "applied")) {
          await engine.query(cleanViewSql(current, current.inView));
        }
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

async function profileTable(engine: BrowserEngine, table: string) {
  const described = await describeTable(engine, table);
  return readProfile(await client(engine).runGuarded(profileSql(table, described)), described);
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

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
    const raw = rawTableName(table);
    const path = localFilePath(`file-${load}`, format);
    await engine.registerFile(path, file);
    const loaded: Current = {
      file,
      path,
      format,
      table,
      rawColumns: [],
      datasetHash: null,
      fixes: [],
      inView: [],
      pendingUpdates: 0,
    };
    current = loaded;
    await createTables(engine, table, path, format);
    loaded.rawColumns = await describeTable(engine, raw);
    loaded.datasetHash = await hashFile(file).catch(() => null);
    if (isStale()) return;

    publish({ status: "loading", fileName: file.name, stage: 2 });
    // The raw table is readable only here. The guard still checks every statement.
    const detection = await detectDefects(
      createSqlClient(engine, () => [raw]).runGuarded,
      raw,
      loaded.rawColumns,
    );
    const recipe = loaded.datasetHash ? await loadRecipe(loaded.datasetHash) : null;
    const replay = replayRecipe(detection.fixes, recipe);
    if (isStale()) return;

    let error: string | null = null;
    loaded.fixes = replay.fixes;
    if (replay.replayed > 0) {
      try {
        await engine.query(cleanViewSql(loaded, replay.fixes));
        loaded.inView = replay.fixes;
      } catch (cause) {
        loaded.fixes = detection.fixes;
        error = `Your earlier fixes could not be reapplied. ${errorText(cause)}`;
      }
    }

    publish({ status: "loading", fileName: file.name, stage: 3 });
    const profile = await profileTable(engine, table);
    if (isStale()) return;

    publish({
      status: "ready",
      file: {
        fileName: file.name,
        fileBytes: file.size,
        tableName: table,
        datasetHash: loaded.datasetHash,
        rows: profile.rows,
        columns: profile.columns,
        loadMs: Math.round(performance.now() - startedAt),
        engineVersion: engine.version,
        cleaning: {
          fixes: loaded.fixes,
          unchecked: detection.unchecked,
          rawRows: detection.rawRows,
          replayed: error ? 0 : replay.replayed,
          notReplayed: replay.notReplayed,
          remembered: loaded.datasetHash !== null,
          recipeId: !error && replay.replayed > 0 ? (recipe?.id ?? null) : null,
          updating: false,
          error,
        },
      },
    });
  } catch (error) {
    if (isStale()) return;
    const engine = await enginePromise?.catch(() => null);
    if (engine) await clearCurrent(engine).catch(() => undefined);
    publish({ status: "error", fileName: file.name, message: errorText(error) });
  }
}

export async function removeLoadedFile() {
  loadNumber += 1;
  publish(IDLE);
  const engine = await enginePromise?.catch(() => null);
  if (engine) await clearCurrent(engine).catch(() => undefined);
}

function patchFile(target: Current, patch: (file: LoadedFile) => LoadedFile) {
  if (current === target && session.status === "ready") {
    publish({ status: "ready", file: patch(session.file) });
  }
}

function patchCleaning(target: Current, change: Partial<Cleaning>) {
  patchFile(target, (file) => ({ ...file, cleaning: { ...file.cleaning, ...change } }));
}

async function rebuildView(target: Current) {
  target.pendingUpdates -= 1;
  // A later click is already queued, and it will build from the newest choices.
  if (target.pendingUpdates > 0 || current !== target) return;

  const chosen = target.fixes;
  try {
    const engine = await getEngine();
    await engine.query(cleanViewSql(target, chosen));
    target.inView = chosen;
    const profile = await profileTable(engine, target.table);
    const saved = target.datasetHash
      ? await saveFixes(target.datasetHash, chosen)
      : { remembered: false, id: null };
    if (target.pendingUpdates > 0) return;
    patchFile(target, (file) => ({
      ...file,
      rows: profile.rows,
      columns: profile.columns,
      cleaning: { ...file.cleaning, remembered: saved.remembered, recipeId: saved.id, updating: false, error: null },
    }));
  } catch (error) {
    if (target.pendingUpdates > 0) return;
    target.fixes = target.inView;
    patchCleaning(target, {
      fixes: target.inView,
      updating: false,
      error: `That change could not be applied, so the table was left as it was. ${errorText(error)}`,
    });
  }
}

function changeFixes(change: (fixes: Fix[]) => Fix[]) {
  const target = current;
  if (!target || session.status !== "ready") return Promise.resolve();
  target.fixes = change(target.fixes);
  target.pendingUpdates += 1;
  patchCleaning(target, { fixes: target.fixes, updating: true, replayed: 0, notReplayed: 0, error: null });
  updates = updates.then(() => rebuildView(target));
  return updates;
}

export const setFixState = (id: string, state: Fix["state"]) =>
  changeFixes((fixes) => fixes.map((fix) => (fix.id === id ? { ...fix, state } : fix)));

export const undoAllFixes = () =>
  changeFixes((fixes) => fixes.map((fix) => ({ ...fix, state: "undone" })));

export type TimedResult = { outcome: GuardedResult; ms: number };

export async function runSql(sql: string): Promise<TimedResult> {
  const startedAt = performance.now();
  const outcome = await client(await getEngine()).runGuarded(sql);
  return { outcome, ms: Math.round(performance.now() - startedAt) };
}
