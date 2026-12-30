import { askWithName, foundNothing, type NameDeps, type NameHint } from "../../lib/agent/names";
import { findNames } from "../../lib/agent/other-names";
import type { AgentRun, AskContext } from "../../lib/agent/run";
import { NAMES_PROMPT_VERSION, type NamesResponse } from "../../lib/agent/schema";

type Deps = NameDeps & { post: (body: string) => Promise<NamesResponse> };

const offered = (hints: readonly NameHint[]) => hints.map(({ column, searched, names, kind, total, via }) => ({ column, searched, names, kind, total, via }));

/**
 * What a person does with the names an empty answer offers, for harness/names.py: when the name they mean is there,
 * they choose it. The names are looked up, asked for and swapped in by the page's own code.
 */
export async function followNames(first: AgentRun, means: Record<string, string>, choices: number, context: AskContext, deps: Deps) {
  const looks = [];
  let run = first;
  let asked: AgentRun | null = null;
  for (;;) {
    const seen: AgentRun[] = [];
    run = await findNames(run, context, deps, (next) => seen.push(next));
    asked ??= run;
    const chosen = run.missing.find(({ column, names }) => names.includes(means[column]));
    looks.push({
      foundNothing: run.result !== null && foundNothing(run.result),
      /** What spelling alone offers, before the model is asked for other names. */
      spelled: offered(seen[0]?.missing ?? []),
      offers: offered(run.missing),
      chosen: chosen ? { column: chosen.column, name: means[chosen.column], place: chosen.names.indexOf(means[chosen.column]) + 1 } : null,
    });
    if (!chosen || looks.length > choices) break;
    run = await askWithName(run, chosen, means[chosen.column], context, deps);
  }
  const request = asked.sent.find(({ purpose }) => purpose === "names");
  return {
    looks,
    /** The request for other names and what came back, or null when it was not needed. */
    asked: request ? { ...asked.otherNames, body: request.body, promptVersion: NAMES_PROMPT_VERSION, tokens: asked.tokens - first.tokens } : null,
    /** The last answer, or null when no name was chosen. */
    after: looks[0].chosen ? { status: run.status, sql: run.sql, sent: run.sent.length, result: { rows: run.result?.rows ?? [], total: run.result?.rows.length ?? 0 } } : null,
  };
}
