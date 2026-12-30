import { quoteIdentifier, quoteStringLiteral } from "../duck/sql-quote";
import type { ResultTable } from "../types";
import { failureText, openRecord, ranFrom, tablesIn, type AgentDeps, type AgentRun, type AskContext } from "./run";

/**
 * The model never sees how a name is written in the data, so it guesses, and a wrong guess finds nothing.
 * When that happens the real names are looked up here, in this tab, and offered. Neither the lookup nor the
 * choice can reach the model: nothing in this file is given a way to send. Asking the model for other names of
 * what was searched for is other-names.ts, and what it answers comes in here as text to compare.
 */

/** The names a column holds are read up to this many, most common first. */
const MAX_NAMES = 5_000;
/** Longer text is a sentence, not a name. */
const MAX_NAME_CHARS = 100;
const MAX_OFFERED = 5;
/** With no name close to the search, a column this small is shown whole. */
const FEW_NAMES = 6;

const WRAPS = ["lower", "upper", "trim"] as const;
type Wrap = (typeof WRAPS)[number];
type Span = { start: number; end: number };

/** One text comparison in the SQL, such as commodity ILIKE '%red onion%'. */
export type TextFilter = {
  table: string;
  column: string;
  op: "in" | "like" | "ilike";
  literals: string[];
  /** Functions around the column and around the text, outermost first. */
  columnWraps: Wrap[];
  literalWraps: Wrap[];
  /** Where the text sits in the SQL, in bytes. */
  span: Span;
  /** Comparisons joined by AND share a group. */
  group: number;
};

/** Text in the SQL that a chosen name replaces, and the functions around its column. */
export type Place = Span & { wraps: Wrap[] };

/**
 * One name being looked for. Comparisons of one column joined by AND are parts of the same name, because a cell
 * holds one name at a time: ILIKE '%red%' AND ILIKE '%onion%' looks for a red onion.
 */
export type NameSearch = { table: string; column: string; filters: TextFilter[]; places: Place[]; group: number };

/** Other names for what a search looked for, as the model gave them. */
export type OtherNames = { table: string; column: string; searched: string[]; names: string[] };

export type NameHint = {
  table: string;
  column: string;
  /** What the SQL looked for, without its wildcards. */
  searched: string[];
  names: string[];
  /**
   * close: spelled like the search. other: the same thing by another name the model gave. all: every name there is
   * to choose. none: nothing to offer.
   */
  kind: "close" | "other" | "all" | "none";
  /** The other names that led to the ones offered. */
  via: string[];
  /** True when the names are only those found beside the rest of the search. */
  narrowed: boolean;
  /** How many different names the column holds, or null when there are too many to read. */
  total: number | null;
  places: Place[];
};

export type PickedName = { column: string; searched: string[]; name: string };

export type NameDeps = Pick<AgentDeps, "run" | "now"> & {
  /** DuckDB's parse of a statement the guard accepts, or null. */
  parse: (sql: string) => Promise<unknown>;
};

type Tables = readonly { name: string; columns: readonly { name: string; type: string }[] }[];
type AstNode = Record<string, unknown>;
const isNode = (value: unknown): value is AstNode => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The bytes of the quoted text at a position, or null unless they spell exactly this value. */
function literalSpan(bytes: Uint8Array, start: unknown, value: string): Span | null {
  const QUOTE = 39;
  if (typeof start !== "number" || start >= bytes.length || bytes[start] !== QUOTE) return null;
  let end = start + 1;
  while (end < bytes.length && (bytes[end] !== QUOTE || bytes[end + 1] === QUOTE)) end += bytes[end] === QUOTE ? 2 : 1;
  const written = new TextDecoder().decode(bytes.subarray(start, end + 1));
  return written === quoteStringLiteral(value) ? { start, end: end + 1 } : null;
}

/** Takes lower(), upper() and trim() off an expression. */
function unwrap(node: unknown): { inner: unknown; wraps: Wrap[] } {
  const wraps: Wrap[] = [];
  let inner = node;
  for (;;) {
    const called = isNode(inner) && inner.class === "FUNCTION" ? inner : null;
    const wrap = WRAPS.find((name) => name === called?.function_name);
    const children = list(called?.children);
    if (!wrap || children.length !== 1) return { inner, wraps };
    wraps.push(wrap);
    inner = children[0];
  }
}

/** The names a statement looks for, read from DuckDB's own parse of it. */
export function readNameSearches(ast: unknown, sql: string, tables: Tables): NameSearch[] {
  const bytes = new TextEncoder().encode(sql);
  const known = tablesIn(sql, tables.map(({ name }) => name));
  const aliases = new Map(known.map((name) => [name.toLowerCase(), name]));
  const found: TextFilter[] = [];
  let groups = 0;

  function readAliases(value: unknown) {
    if (Array.isArray(value)) return value.forEach(readAliases);
    if (!isNode(value)) return;
    if (value.type === "BASE_TABLE" && value.alias) {
      const table = known.find((name) => name.toLowerCase() === String(value.table_name).toLowerCase());
      if (table) aliases.set(String(value.alias).toLowerCase(), table);
    }
    Object.values(value).forEach(readAliases);
  }

  /** The loaded text column an expression names, unless more than one could be meant. */
  function columnOf(node: unknown) {
    if (!isNode(node) || node.class !== "COLUMN_REF") return null;
    const path = list(node.column_names).map(String);
    if (path.length < 1 || path.length > 2) return null;
    const from = path.length === 2 ? [aliases.get(path[0].toLowerCase())] : known;
    const matches = tables
      .filter(({ name }) => from.includes(name))
      .flatMap((table) =>
        table.columns
          .filter(({ name, type }) => type === "VARCHAR" && name.toLowerCase() === path.at(-1)?.toLowerCase())
          .map(({ name }) => ({ table: table.name, column: name })),
      );
    return matches.length === 1 ? matches[0] : null;
  }

  function add(op: TextFilter["op"], left: unknown, texts: readonly unknown[], group: number) {
    const column = unwrap(left);
    const target = columnOf(column.inner);
    const read = texts.map((text) => {
      const { inner, wraps } = unwrap(text);
      const value = isNode(inner) && inner.class === "CONSTANT" && isNode(inner.value) ? inner.value.value : null;
      const span = isNode(inner) && typeof value === "string" ? literalSpan(bytes, inner.query_location, value) : null;
      return span && typeof value === "string" ? { value, wraps, span } : null;
    });
    if (!target || read.length === 0) return;
    const whole = read.filter((item) => item !== null);
    // A list is replaced as one piece, so every entry has to be plain text.
    if (whole.length !== read.length || (whole.length > 1 && whole.some(({ wraps }) => wraps.length > 0))) return;

    found.push({
      ...target,
      op,
      literals: whole.map(({ value }) => value),
      columnWraps: column.wraps,
      literalWraps: whole[0].wraps,
      span: { start: whole[0].span.start, end: whole[whole.length - 1].span.end },
      group,
    });
  }

  function walk(value: unknown, group: number | null) {
    if (Array.isArray(value)) return value.forEach((item) => walk(item, null));
    if (!isNode(value)) return;
    // What a NOT asks for is not being looked for.
    if (value.type === "OPERATOR_NOT") return;
    if (value.type === "CONJUNCTION_AND") {
      const shared = group ?? ++groups;
      return list(value.children).forEach((child) => walk(child, shared));
    }
    const own = group ?? ++groups;
    const children = list(value.children);
    if (value.type === "COMPARE_EQUAL") {
      add("in", value.left, [value.right], own);
      add("in", value.right, [value.left], own);
    } else if (value.type === "COMPARE_IN") add("in", children[0], children.slice(1), own);
    else if (value.function_name === "~~") add("like", children[0], children.slice(1), own);
    else if (value.function_name === "~~*") add("ilike", children[0], children.slice(1), own);
    Object.values(value).forEach((item) => walk(item, null));
  }

  readAliases(ast);
  walk(ast, null);

  const byName = new Map<string, TextFilter[]>();
  for (const filter of found) {
    const key = JSON.stringify([filter.table, filter.column, filter.group]);
    byName.set(key, [...(byName.get(key) ?? []), filter]);
  }
  const searches = new Map<string, NameSearch>();
  for (const filters of byName.values()) {
    const { table, column, group } = filters[0];
    // The same search can appear more than once, as in two parts of a WITH. A choice changes it everywhere.
    const key = JSON.stringify([table, column, [...new Set(filters.map(filterSql))].sort()]);
    const places = filters.map(({ span, columnWraps }) => ({ ...span, wraps: columnWraps }));
    const same = searches.get(key);
    if (same) same.places.push(...places);
    else searches.set(key, { table, column, group, filters: [...filters].sort((a, b) => a.span.start - b.span.start), places });
  }
  return [...searches.values()];
}

const wrapSql = (wraps: readonly Wrap[], inner: string) => wraps.reduceRight((sql, wrap) => `${wrap}(${sql})`, inner);

/** A comparison written again from its parts. Nothing of the original text is reused. */
export function filterSql({ column, op, literals, columnWraps, literalWraps }: TextFilter) {
  const left = wrapSql(columnWraps, quoteIdentifier(column));
  const texts = literals.map((literal) => wrapSql(literalWraps, quoteStringLiteral(literal)));
  return op === "in" ? `${left} IN (${texts.join(", ")})` : `${left} ${op.toUpperCase()} ${texts[0]}`;
}

const searchSql = ({ filters }: NameSearch) => filters.map((filter) => `(${filterSql(filter)})`).join(" AND ");

const SMALL_WORDS = new Set(["of", "the", "and", "in", "for", "de"]);

/** A Roman numeral up to 39 in digits, since III and 3 are one number. Any other word stays as it is. */
function inDigits(word: string) {
  const roman = /^(x{0,3})(ix|iv|v?i{0,3})$/.exec(word);
  if (!word || !roman) return word;
  const [, tens, ones] = roman;
  const units = ones === "ix" ? 9 : ones === "iv" ? 4 : (ones.startsWith("v") ? 5 : 0) + ones.replace("v", "").length;
  return String(tens.length * 10 + units);
}

/** The words of a name, with accents, capitals and punctuation set aside. 4A and IV-A are both 4 and A. */
const wordsOf = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/(\p{N})(?=\p{L})|(\p{L})(?=\p{N})/gu, "$& ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map(inDigits);

/** How much of two strings is shared, by pairs of letters: 1 is the same, 0 is nothing. */
function overlap(a: string, b: string) {
  const pairs = (text: string) => Array.from({ length: Math.max(0, text.length - 1) }, (_, at) => text.slice(at, at + 2));
  const left = pairs(a);
  const right = pairs(b);
  if (left.length === 0 || right.length === 0) return 0;
  const rest = [...right];
  const shared = left.filter((pair) => {
    const at = rest.indexOf(pair);
    if (at >= 0) rest.splice(at, 1);
    return at >= 0;
  }).length;
  return (2 * shared) / (left.length + right.length);
}

/** Two spellings are alike when they share at least this much. One wrong letter in a long word keeps far more. */
const ALIKE = 2 / 3;

/** Numbers are the same or they are not: 12 is not nearly 13. */
const isNumber = (word: string) => /\d/.test(word);

function wordMatch(a: string, b: string) {
  if (a === b) return 1;
  if (isNumber(a) || isNumber(b)) return 0;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (short.length >= 3 && long.startsWith(short) && long.length - short.length <= 3) return 0.9;
  const shared = overlap(a, b);
  return shared >= ALIKE ? shared * 0.9 : 0;
}

/** How much of one set of words is found in another. */
const covered = (words: readonly string[], by: readonly string[]) =>
  words.reduce((sum, word) => sum + Math.max(...by.map((other) => wordMatch(word, other))), 0) / words.length;

/**
 * How well a name answers a search, from 0 to 1: its words in any order, its initials, or its spelling.
 * `all` is stricter: every word of the search has to be in the name.
 */
export function closeness(searched: string, name: string, all = false) {
  const asked = wordsOf(searched);
  const held = wordsOf(name);
  if (asked.length === 0 || held.length === 0) return 0;
  const initials = (words: readonly string[]) =>
    words
      .filter((word) => !SMALL_WORDS.has(word))
      .map((word) => word[0])
      .join("");
  if (asked.length === 1 && held.length > 1 && asked[0] === initials(held)) return 1;
  if (held.length === 1 && asked.length > 1 && held[0] === initials(asked)) return 1;
  if (all) return covered(asked, held);
  const spelling = [...asked, ...held].some(isNumber) ? 0 : overlap(asked.join(""), held.join(""));
  // A name that is wholly inside the search is close too, as Quezon is to Quezon Province, but not as close.
  return Math.max(covered(asked, held), covered(held, asked) >= 0.9 ? 0.75 : 0, spelling >= ALIKE ? spelling : 0);
}

/** The names closest to a search, best first, or none when nothing is close. */
export function closest(searched: readonly string[], names: readonly string[]) {
  const scored = names
    .map((name) => ({ name, score: Math.max(...searched.map((text) => closeness(text, name))) }))
    // Half is not enough: Bicol Region and Region V share one word of two, and every region has that one.
    .filter(({ score }) => score > 0.5)
    // Equal scores keep the order they came in, which is most rows first; a shorter name wins before that.
    .sort((a, b) => b.score - a.score || wordsOf(a.name).length - wordsOf(b.name).length);
  return scored
    .filter(({ score }) => score >= scored[0].score - 0.25)
    .slice(0, MAX_OFFERED)
    .map(({ name }) => name);
}

/** The names that hold every word of another name, and which of those names led to them. */
export function knownAs(given: readonly string[], names: readonly string[]) {
  const scored = names
    .map((name) => ({ name, at: given.findIndex((other) => closeness(other, name, true) >= 0.9) }))
    .filter(({ at }) => at >= 0)
    // The model gives the likeliest name first, so its order decides, then the shorter name.
    .sort((a, b) => a.at - b.at || wordsOf(a.name).length - wordsOf(b.name).length)
    .slice(0, MAX_OFFERED);
  return { names: scored.map(({ name }) => name), via: [...new Set(scored.map(({ at }) => given[at]))] };
}

/** An answer that may have come from a search that matched nothing. */
export function foundNothing({ rows, columns }: ResultTable) {
  const nothing = (cell: unknown) => cell === null || cell === 0;
  if (rows.length <= 1) return rows.length === 0 || rows[0].some(nothing);
  return columns.some((_, index) => rows.every((row) => row[index] === null));
}

const readable = (literal: string) => literal.replaceAll("%", " ").replace(/\s+/g, " ").trim();

/** What a search looked for, as a person would say it: the entries of a list, or the parts of one name together. */
function searchedText({ filters }: NameSearch) {
  const parts = filters.map(({ literals }) => literals.map(readable).filter(Boolean));
  return parts.length === 1 ? parts[0] : [parts.map((entries) => entries.join(" ")).join(" ").trim()].filter(Boolean);
}

export const sameSearch = (a: Pick<OtherNames, "table" | "column" | "searched">, b: Pick<OtherNames, "table" | "column" | "searched">) =>
  a.table === b.table && a.column === b.column && JSON.stringify(a.searched) === JSON.stringify(b.searched);

/** For each search that matches no row at all, the names the column really has. */
export async function offerNames(
  run: Pick<AgentRun, "status" | "sql" | "result">,
  tables: Tables,
  deps: NameDeps,
  given: readonly OtherNames[] = [],
): Promise<NameHint[]> {
  if (run.status !== "answered" || !run.sql || !run.result || !foundNothing(run.result)) return [];
  const searches = readNameSearches(await deps.parse(run.sql), run.sql, tables).filter((search) => searchedText(search).length > 0);

  async function rowsOf(sql: string) {
    const { outcome } = await deps.run(sql);
    return outcome.status === "ok" ? outcome.result.rows : [];
  }

  const matches = new Map<NameSearch, number>();
  for (const table of new Set(searches.map((search) => search.table))) {
    const own = searches.filter((search) => search.table === table);
    const counts = own.map((search, at) => `COUNT(*) FILTER (WHERE ${searchSql(search)}) AS n${at}`);
    const [row] = await rowsOf(`SELECT ${counts.join(", ")} FROM ${quoteIdentifier(table)}`);
    own.forEach((search, at) => row && matches.set(search, Number(row[at])));
  }

  const hints: NameHint[] = [];
  for (const search of searches.filter((item) => matches.get(item) === 0)) {
    const beside = searches.filter(
      (other) => other.group === search.group && other.table === search.table && (matches.get(other) ?? 0) > 0,
    );
    const column = quoteIdentifier(search.column);
    const rest = beside.length > 0 ? beside.map(searchSql).join(" AND ") : "TRUE";
    const rows = await rowsOf(
      `SELECT ${column} AS name, COUNT(*) FILTER (WHERE ${rest}) AS beside, COUNT(*) AS n FROM ${quoteIdentifier(search.table)} ` +
        `WHERE trim(${column}) <> '' AND length(${column}) <= ${MAX_NAME_CHARS} ` +
        `GROUP BY 1 ORDER BY beside DESC, n DESC, name LIMIT ${MAX_NAMES + 1}`,
    );
    // Inside LIKE a % would match more than the name it is part of.
    const usable = rows.slice(0, MAX_NAMES).filter(([name]) => search.filters.every(({ op }) => op === "in") || !String(name).includes("%"));
    const all = usable.map(([name]) => String(name));
    const together = usable.filter(([, count]) => Number(count) > 0).map(([name]) => String(name));
    const searched = searchedText(search);
    const base = {
      table: search.table,
      column: search.column,
      searched,
      total: rows.length > MAX_NAMES ? null : rows.length,
      places: search.places,
      via: [],
    };
    const others = given.find((item) => sameSearch(item, base))?.names ?? [];

    const narrowed = beside.length > 0 && together.length > 0;
    // A name found beside the rest of the search comes first: choosing any other would find nothing again.
    const few = narrowed ? together : all;
    const near = [few, all].map((names) => closest(searched, names)).find((names) => names.length > 0);
    const known = [few, all].map((names) => knownAs(others, names)).find(({ names }) => names.length > 0);
    if (near) hints.push({ ...base, names: near, kind: "close", narrowed: false });
    else if (known) hints.push({ ...base, ...known, kind: "other", narrowed: false });
    else if (few.length > 0 && few.length <= FEW_NAMES) hints.push({ ...base, names: few, kind: "all", narrowed });
    else hints.push({ ...base, names: [], kind: "none", narrowed: false });
  }
  return hints;
}

/** The same SQL with one name in place of what was searched for. Every other byte stays as it was. */
export function withName(sql: string, { places }: Pick<NameHint, "places">, name: string) {
  const change: Record<Wrap, (text: string) => string> = {
    lower: (text) => text.toLowerCase(),
    upper: (text) => text.toUpperCase(),
    trim: (text) => text.replace(/^ +| +$/g, ""),
  };
  const bytes = new TextEncoder().encode(sql);
  const decoder = new TextDecoder();
  let out = "";
  let at = 0;
  for (const { start, end, wraps } of [...places].sort((a, b) => a.start - b.start)) {
    out += decoder.decode(bytes.subarray(at, start)) + quoteStringLiteral(wraps.reduceRight((value, wrap) => change[wrap](value), name));
    at = end;
  }
  return out + decoder.decode(bytes.subarray(at));
}

/** “a”, “b” or “c”. */
export function quoted(texts: readonly string[], joiner = "or") {
  const marked = texts.map((text) => `“${text}”`);
  return marked.length > 1 ? `${marked.slice(0, -1).join(", ")} ${joiner} ${marked.at(-1)}` : marked.join("");
}

/**
 * Runs an answer's SQL again with a chosen name in it. It is a new record beside the empty one, and it goes
 * through runGuarded like any other. A failure is shown and not repaired, because a repair asks the model.
 */
export async function askWithName(
  from: AgentRun,
  hint: NameHint,
  name: string,
  context: AskContext,
  { run: runSql, now = () => performance.now() }: Pick<AgentDeps, "run" | "now">,
  onUpdate?: (run: AgentRun) => void,
): Promise<AgentRun> {
  const { run, publish, setStep, finish, conclude } = openRecord(from.question, context, now, onUpdate);
  const sql = withName(from.sql ?? "", hint, name);
  const reply = { understanding: "", plan: [], tables: [], chart: null, clarify: null, unanswerable: null, ...from.reply, sql };
  run.reply = reply;
  run.sql = sql;
  run.picked = [...from.picked, { column: hint.column, searched: hint.searched, name }];
  // A second wrong name can still be found by the names the model already gave, without asking again.
  run.otherNames = from.otherNames?.status === "given" ? from.otherNames : null;
  run.tablesUsed = tablesIn(sql, context.tables.map((table) => table.name));
  publish();

  const { outcome, ms } = await runSql(sql);
  const error = failureText(outcome);
  run.attempts.push({ sql, status: outcome.status, error, ms });
  const swap = `The same SQL with ${quoted([name])} in place of ${quoted(hint.searched)}`;
  if (outcome.status !== "ok") {
    setStep({ n: "4", label: "Run", detail: `${swap}. ${error ?? "Failed"}`, ms, status: "critical" });
    return finish("failed", error);
  }
  run.result = outcome.result;
  setStep({ n: "4", label: "Run", detail: `${swap}: ${ranFrom(outcome.result, run.tablesUsed)}`, ms });
  await conclude(outcome.result, sql, reply);
  return finish("answered");
}
