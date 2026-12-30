import { offerNames, type NameDeps, type NameHint, type OtherNames } from "./names";
import { buildNamesPayload, byteLength } from "./payload";
import type { AgentRun, AskContext } from "./run";
import { MAX_OTHER_NAMES, MAX_SEARCHES, type NamesResponse } from "./schema";

type PostNames = (body: string) => Promise<NamesResponse>;
type Search = Pick<NameHint, "table" | "column" | "searched">;

/** A name spelled like the search, or a whole short column, is enough to choose from. Anything else is worth asking about. */
export const needsOtherNames = ({ kind, narrowed }: Pick<NameHint, "kind" | "narrowed">) => kind === "none" || (kind === "all" && narrowed);

/**
 * True while the SQL is still the model's own. Once a person has chosen a name, the SQL holds a value from the data,
 * and SQL from a link was written by someone else, so nothing from either is ever sent.
 */
const isModelsOwn = (run: AgentRun) => run.sent.length > 0 && run.picked.length === 0 && run.shared === null;

/**
 * Asks the model for other names of what its SQL looked for and did not find, such as an English name for a local
 * one. It sends the question, the column names and types, and the text it searched for, which is all its own or the
 * asker's words. It is given the searches and not the names found in the data, so it has no such name to send.
 *
 * The request is added to the answer's record, and the names come back as text to compare inside this tab.
 */
export async function askOtherNames(
  run: AgentRun,
  hints: readonly NameHint[],
  context: AskContext,
  { post }: { post: PostNames },
  onUpdate: (run: AgentRun) => void = () => undefined,
): Promise<AgentRun> {
  const searches: Search[] = hints
    .filter(needsOtherNames)
    .filter(({ searched }) => searched.length > 0 && searched.length <= 20 && searched.every((text) => text.length <= 200))
    .slice(0, MAX_SEARCHES)
    .map(({ table, column, searched }) => ({ table, column, searched }));
  if (searches.length === 0 || !isModelsOwn(run)) return run;

  const body = buildNamesPayload(run.question, context, searches.map(({ table, column, searched }) => ({ table, column, text: searched })));
  const sent = [...run.sent, { purpose: "names" as const, body, bytes: byteLength(body), at: new Date().toISOString() }];
  const asking: AgentRun = {
    ...run,
    sent,
    analysis: run.analysis && { ...run.analysis, sent },
    otherNames: { status: "asking", given: [], error: null },
  };
  onUpdate(asking);

  const response = await post(body).catch((): NamesResponse => ({ ok: false, error: "The request could not reach the server." }));
  if (!response.ok) return { ...asking, otherNames: { status: "failed", given: [], error: response.error } };

  const given: OtherNames[] = searches.map((search, at) => ({
    ...search,
    names: [...new Set((response.found[at]?.other_names ?? []).map((name) => name.trim()).filter(Boolean))].slice(0, MAX_OTHER_NAMES),
  }));
  const tokens = run.tokens + response.tokens;
  return {
    ...asking,
    tokens,
    remaining: response.remaining,
    analysis: asking.analysis && { ...asking.analysis, cost: { ...asking.analysis.cost, tokens } },
    otherNames: { status: "given", given, error: null },
  };
}

/**
 * What happens after an answer that found nothing: the names the data has are looked up in this tab, and the model
 * is asked for other names only when none of them is close. The answer itself is already on the page.
 */
export async function findNames(
  answered: AgentRun,
  context: AskContext,
  deps: NameDeps & { post: PostNames },
  onUpdate: (run: AgentRun) => void = () => undefined,
): Promise<AgentRun> {
  const missing = await offerNames(answered, context.tables, deps, answered.otherNames?.given);
  if (missing.length === 0) return answered;
  const run = { ...answered, missing };
  onUpdate(run);

  const asked = await askOtherNames(run, missing, context, deps, onUpdate);
  if (asked === run) return run;
  const next = asked.otherNames?.status === "given" ? await offerNames(asked, context.tables, deps, asked.otherNames.given) : missing;
  const done = { ...asked, missing: next };
  onUpdate(done);
  return done;
}
