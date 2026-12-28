import "server-only";
import { readFile } from "node:fs/promises";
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

/** Read at build time. The path is fixed, so the build traces this one file rather than the project. */
export async function loadResults(): Promise<LoadedResults> {
  const text = await readFile(path.join(process.cwd(), "public", "results.json"), "utf8").catch(() => null);
  return parseResults(text);
}

/** The red-team run, or null when it is missing or malformed: the page then says no run is published. */
export async function loadRedTeam(): Promise<RedTeam | null> {
  const text = await readFile(path.join(process.cwd(), "public", "redteam.json"), "utf8").catch(() => null);
  try {
    return text === null ? null : (RedTeam.safeParse(JSON.parse(text)).data ?? null);
  } catch {
    return null;
  }
}
