import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { RedTeam } from "../redteam";
import { Results } from "../results";

export type LoadedResults = { status: "ok"; results: Results } | { status: "missing" } | { status: "invalid" };

/** A missing or malformed file renders the page's no-run state, never a placeholder figure. */
export function parseResults(text: string | null): LoadedResults {
  if (text === null) return { status: "missing" };
  try {
    const parsed = Results.safeParse(JSON.parse(text));
    return parsed.success ? { status: "ok", results: parsed.data } : { status: "invalid" };
  } catch {
    return { status: "invalid" };
  }
}

/**
 * Read while the page is built, and synchronously so the whole page is prebuilt: a published run changes only with a
 * deploy. A page the server rebuilt later would also lose its list of allowed scripts (scripts/lock-scripts.mjs).
 * The path is fixed, so the build traces these two files rather than the project.
 */
function readPublished(name: "results.json" | "redteam.json"): string | null {
  try {
    return readFileSync(path.join(process.cwd(), "public", name), "utf8");
  } catch {
    return null;
  }
}

export const loadResults = (): LoadedResults => parseResults(readPublished("results.json"));

/** The red-team run, or null when it is missing or malformed: the page then says no run is published. */
export function loadRedTeam(): RedTeam | null {
  const text = readPublished("redteam.json");
  try {
    return text === null ? null : (RedTeam.safeParse(JSON.parse(text)).data ?? null);
  } catch {
    return null;
  }
}
