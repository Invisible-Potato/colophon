import { openDB, type IDBPDatabase } from "idb";
import { z } from "zod";
import type { CleaningRecipe, Fix } from "../types";

const DATABASE = "colophon";
const STORE = "recipes";

const recipeSchema = z.object({
  id: z.string().min(1),
  datasetHash: z.string().regex(/^[0-9a-f]{16}$/),
  at: z.string(),
  fixes: z.array(
    z.object({
      id: z.string().min(1),
      column: z.string(),
      defect: z.enum([
        "date-format",
        "totals-row",
        "numeric-as-text",
        "case-variants",
        "trailing-space",
        "null-sentinel",
      ]),
      evidence: z.string(),
      affected: z.number().int().nonnegative(),
      state: z.enum(["applied", "left", "undone"]),
      sql: z.string(),
      params: z
        .object({ formats: z.array(z.string()).optional(), keyColumns: z.array(z.string()).optional() })
        .optional(),
    }),
  ),
});

let database: Promise<IDBPDatabase> | null = null;

function openRecipes() {
  database ??= openDB(DATABASE, 1, {
    upgrade(db) {
      db.createObjectStore(STORE, { keyPath: "datasetHash" });
    },
  });
  return database;
}

/** sha-256 of the file's bytes, first 16 hex characters. */
export async function hashFile(file: Blob) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest).slice(0, 8), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Browser storage can be edited, so a stored recipe is checked before it is believed. */
export function parseRecipe(value: unknown): CleaningRecipe | null {
  const parsed = recipeSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export async function loadRecipe(datasetHash: string) {
  try {
    return parseRecipe(await (await openRecipes()).get(STORE, datasetHash));
  } catch {
    return null;
  }
}

/**
 * Returns whether the choices were kept, and the id of the saved recipe. Storage can be
 * blocked in a private window. Each save gets a new id, so an answer names the exact recipe.
 */
export async function saveFixes(datasetHash: string, fixes: readonly Fix[]) {
  try {
    const db = await openRecipes();
    if (fixes.every((fix) => fix.state === "undone")) {
      await db.delete(STORE, datasetHash);
      return { remembered: true, id: null };
    }
    const recipe: CleaningRecipe = {
      id: crypto.randomUUID(),
      datasetHash,
      fixes: [...fixes],
      at: new Date().toISOString(),
    };
    await db.put(STORE, recipe);
    return { remembered: true, id: recipe.id };
  } catch {
    return { remembered: false, id: null };
  }
}

/**
 * Takes only each fix's state from the recipe. What a fix does always comes from
 * running the checks again on these same bytes.
 */
export function replayRecipe(detected: readonly Fix[], recipe: CleaningRecipe | null) {
  const stored = new Map(recipe?.fixes.map((fix) => [fix.id, fix]));
  const known = new Set(detected.map((fix) => fix.id));
  const fixes = detected.map((fix) => ({ ...fix, state: stored.get(fix.id)?.state ?? fix.state }));
  return {
    fixes,
    replayed: fixes.filter((fix) => fix.state === "applied").length,
    notReplayed: (recipe?.fixes ?? []).filter((fix) => fix.state === "applied" && !known.has(fix.id)).length,
  };
}
