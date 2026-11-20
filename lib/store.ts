import { openDB, type IDBPDatabase } from "idb";

/**
 * This browser's own store: cleaning recipes and column meanings, keyed by a file's hash.
 * Everything read back from it is validated, because browser storage can be edited.
 */
const DATABASE = "colophon";
const VERSION = 2;

export const RECIPES = "recipes";
export const MEANINGS = "meanings";

let database: Promise<IDBPDatabase> | null = null;

export function openStore() {
  database ??= openDB(DATABASE, VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) db.createObjectStore(RECIPES, { keyPath: "datasetHash" });
      if (oldVersion < 2) db.createObjectStore(MEANINGS, { keyPath: "datasetHash" });
    },
  });
  return database;
}
