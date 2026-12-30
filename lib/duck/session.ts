import type { JoinStats } from "../agent/checks";
import {
  loadMeanings,
  meaningsRequest,
  mergeSuggestions,
  NO_MEANINGS,
  postMeanings,
  saveMeanings,
  type ColumnMeaning,
  type Meanings,
} from "../agent/meanings";
import type { JoinKey } from "../agent/schema";
import { buildCleanViewSql, type SourceColumn } from "../clean/apply";
import { detectDefects } from "../clean/detect";
import { hashFile, loadRecipe, replayRecipe, saveFixes } from "../clean/recipe";
import type { ColumnMeta, Fix } from "../types";
import type { BrowserEngine } from "./browser";
import { createSqlClient, type GuardedResult } from "./client";
import { countJoin, proposeJoinKeys, type JoinProposal } from "./join";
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

/** A second file, loaded as its own table and related to the first through a confirmed key. */
export type SecondTable = {
  status: "loading" | "ready" | "error";
  fileName: string;
  tableName: string;
  /** sha-256 of the file's bytes, first 16 hex, or null when hashing failed. */
  datasetHash: string | null;
  rows: number | null;
  columns: ColumnMeta[];
  /** Column pairs that share values, best first, found in this tab. */
  proposals: JoinProposal[];
  /** The key the user confirmed, or null until they do. */
  key: JoinKey | null;
  stats: JoinStats | null;
  busy: boolean;
  error: string | null;
};

/** Where a loaded file came from: opened by the visitor, or the public dataset bundled with the site. */
export type FileOrigin = "file" | "bundled";

export type LoadedFile = {
  fileName: string;
  origin: FileOrigin;
  fileBytes: number;
  tableName: string;
  /** sha-256 of the file's bytes, first 16 hex, or null when hashing failed. */
  datasetHash: string | null;
  rows: number | null;
  columns: ColumnMeta[];
  loadMs: number;
  engineVersion: string;
  cleaning: Cleaning;
  meanings: Meanings;
  second: SecondTable | null;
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

type SecondCurrent = { file: File; path: string; format: FileFormat; table: string };

const IDLE: DataSession = { status: "idle" };

let session: DataSession = IDLE;
let enginePromise: Promise<BrowserEngine> | null = null;
let current: Current | null = null;
let second: SecondCurrent | null = null;
let loadNumber = 0;
let secondNumber = 0;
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
        if (second) {
          await engine.registerFile(second.path, second.file);
          await createTables(engine, second.table, second.path, second.format);
        }
      }),
    )
    .catch((error) => {
      enginePromise = null;
      throw error;
    });
  return enginePromise;
}

/** User and model SQL can read the cleaned first table and the second table's view, nothing else. */
const client = (engine: BrowserEngine) =>
  createSqlClient(engine, () => [current?.table, second?.table].filter((name): name is string => Boolean(name)));

async function clearSecond(engine: BrowserEngine) {
  if (!second) return;
  const previous = second;
  second = null;
  await dropTables(engine, previous.table, previous.format);
  await engine.dropFile(previous.path);
}

async function clearCurrent(engine: BrowserEngine) {
  await clearSecond(engine);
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

export async function loadFile(file: File, { origin = "file" }: { origin?: FileOrigin } = {}) {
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
    const savedMeanings = loaded.datasetHash ? await loadMeanings(loaded.datasetHash) : null;
    if (isStale()) return;

    publish({
      status: "ready",
      file: {
        fileName: file.name,
        fileBytes: file.size,
        origin,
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
        meanings: savedMeanings
          ? { ...NO_MEANINGS, columns: savedMeanings, status: "ready" }
          : { ...NO_MEANINGS, remembered: loaded.datasetHash !== null },
        second: null,
      },
    });
  } catch (error) {
    if (isStale()) return;
    const engine = await enginePromise?.catch(() => null);
    if (engine) await clearCurrent(engine).catch(() => undefined);
    publish({ status: "error", fileName: file.name, message: errorText(error) });
  }
}

/**
 * Fetches a public dataset from this site and loads it like an opened file. Opening a file of your own
 * while it downloads wins: the download is dropped rather than replacing your file.
 */
export async function loadBundled(url: string, fileName: string) {
  const load = ++loadNumber;
  publish({ status: "loading", fileName, stage: 0 });
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`The dataset could not be downloaded from this site (HTTP ${response.status}).`);
    const blob = await response.blob();
    if (load !== loadNumber) return;
    await loadFile(new File([blob], fileName), { origin: "bundled" });
  } catch (error) {
    if (load !== loadNumber) return;
    publish({ status: "error", fileName, message: errorText(error) });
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
    // A fix can change which rows match the second table, so the join counts are taken again.
    const key = session.status === "ready" ? session.file.second?.key : null;
    const stats = key ? await countJoin(client(engine).runGuarded, key) : null;
    if (target.pendingUpdates > 0) return;
    patchFile(target, (file) => ({
      ...file,
      rows: profile.rows,
      columns: profile.columns,
      cleaning: { ...file.cleaning, remembered: saved.remembered, recipeId: saved.id, updating: false, error: null },
      second: file.second && key ? { ...file.second, stats } : file.second,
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

/** Applies exactly these fixes and no others: the visitor's choice to use a share link's fixes. */
export const applyOnlyFixes = (ids: readonly string[]) =>
  changeFixes((fixes) =>
    fixes.map((fix) => ({ ...fix, state: ids.includes(fix.id) ? "applied" : fix.state === "applied" ? "undone" : fix.state })),
  );

export const undoAllFixes = () =>
  changeFixes((fixes) => fixes.map((fix) => ({ ...fix, state: "undone" })));

function patchMeanings(target: Current, change: Partial<Meanings>) {
  patchFile(target, (file) => ({ ...file, meanings: { ...file.meanings, ...change } }));
}

/** One request, names and types only, for a suggested meaning per column. */
export async function suggestMeanings() {
  const target = current;
  if (!target || session.status !== "ready" || session.file.meanings.status === "asking") return;
  const file = session.file;
  const request = meaningsRequest({
    name: file.tableName,
    columns: file.columns.map(({ name, type }) => ({ name, type })),
  });
  patchMeanings(target, { status: "asking", error: null, sent: request.record });
  const response = await postMeanings(request.body);
  if (current !== target || session.status !== "ready") return;
  if (!response.ok) {
    patchMeanings(target, { status: "error", error: response.error });
    return;
  }
  const columns = mergeSuggestions(
    session.file.meanings.columns,
    response.meanings,
    session.file.columns.map(({ name }) => name),
  );
  const remembered = target.datasetHash ? await saveMeanings(target.datasetHash, columns) : false;
  patchMeanings(target, { columns, status: "ready", remembered });
}

/** Confirms a meaning, or replaces it with the user's own words, which count as confirmed. */
export async function setMeaning(column: string, meaning: ColumnMeaning) {
  const target = current;
  if (!target || session.status !== "ready") return;
  const columns = { ...session.file.meanings.columns, [column]: { ...meaning, meaning: meaning.meaning.slice(0, 300) } };
  patchMeanings(target, { columns, status: "ready" });
  const remembered = target.datasetHash ? await saveMeanings(target.datasetHash, columns) : false;
  patchMeanings(target, { remembered });
}

function patchSecond(target: Current, change: Partial<SecondTable> | null) {
  patchFile(target, (file) => ({
    ...file,
    second: change === null ? null : ({ ...(file.second as SecondTable), ...change } as SecondTable),
  }));
}

/** Loads a second file as its own table, then looks for columns it shares values with. */
export async function loadSecondFile(file: File) {
  const target = current;
  if (!target || session.status !== "ready") return;
  const number = ++secondNumber;
  const isStale = () => number !== secondNumber || current !== target;
  const start: SecondTable = {
    status: "loading",
    fileName: file.name,
    tableName: "",
    datasetHash: null,
    rows: null,
    columns: [],
    proposals: [],
    key: null,
    stats: null,
    busy: false,
    error: null,
  };
  patchFile(target, (loaded) => ({ ...loaded, second: start }));
  const format = detectFormat(file.name);
  if (!format) {
    patchSecond(target, { status: "error", error: "This file type is not supported. Use CSV, TSV, JSON or Parquet." });
    return;
  }
  try {
    const engine = await getEngine();
    await clearSecond(engine);
    let table = tableNameFromFile(file.name);
    if (table === target.table || table === rawTableName(target.table)) table = `${table}_2`;
    const path = localFilePath(`second-${number}`, format);
    await engine.registerFile(path, file);
    second = { file, path, format, table };
    await createTables(engine, table, path, format);
    const profile = await profileTable(engine, table);
    const datasetHash = await hashFile(file).catch(() => null);
    if (isStale()) return;
    const proposals = await proposeJoinKeys(
      client(engine).runGuarded,
      { table: target.table, columns: (session.status === "ready" ? session.file.columns : []) },
      { table, columns: profile.columns },
    );
    if (isStale()) return;
    patchSecond(target, { status: "ready", tableName: table, datasetHash, rows: profile.rows, columns: profile.columns, proposals });
  } catch (error) {
    if (isStale()) return;
    const engine = await enginePromise?.catch(() => null);
    if (engine) await clearSecond(engine).catch(() => undefined);
    patchSecond(target, { status: "error", error: errorText(error) });
  }
}

export async function removeSecondFile() {
  const target = current;
  secondNumber += 1;
  if (target) patchSecond(target, null);
  const engine = await enginePromise?.catch(() => null);
  if (engine) await clearSecond(engine).catch(() => undefined);
}

/** Confirms a proposed pair as the join key and counts what a join on it leaves out. */
export async function chooseJoinKey(proposal: JoinProposal | null) {
  const target = current;
  if (!target || !second || session.status !== "ready" || !session.file.second) return;
  if (!proposal) {
    patchSecond(target, { key: null, stats: null });
    return;
  }
  const key: JoinKey = {
    left_table: target.table,
    left_column: proposal.leftColumn,
    right_table: second.table,
    right_column: proposal.rightColumn,
  };
  patchSecond(target, { busy: true });
  const stats = await countJoin(client(await getEngine()).runGuarded, key);
  if (current !== target) return;
  patchSecond(target, { key, stats, busy: false });
}

export type TimedResult = { outcome: GuardedResult; ms: number };

export async function runSql(sql: string): Promise<TimedResult> {
  const startedAt = performance.now();
  const outcome = await client(await getEngine()).runGuarded(sql);
  return { outcome, ms: Math.round(performance.now() - startedAt) };
}

/** DuckDB's parse of a statement the guard accepts, without running it. */
export const parseSql = async (sql: string) => client(await getEngine()).parse(sql);
