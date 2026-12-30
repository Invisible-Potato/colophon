import { quoteIdentifier, quoteStringLiteral } from "../duck/sql-quote";
import type { ResultTable } from "../types";
import { failureText, openRecord, ranFrom, tablesIn, type AgentDeps, type AgentRun, type AskContext } from "./run";

/**
 * The model never sees how a name is written in the data, so it guesses, and a wrong guess finds nothing.
 * When that happens the real names are looked up here, in this tab, and offered. Neither the lookup nor the
 * choice can reach the model: nothing in this file is given a way to send.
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
  /** Where the text sits in the SQL, in bytes. The same comparison can appear more than once. */
  spans: Span[];
  /** Comparisons joined by AND share a group. */
  group: number;
};

export type NameHint = {
  table: string;
  column: string;
  /** What the SQL looked for, without its wildcards. */
  searched: string[];
  names: string[];
  /** close: spelled like the search. all: every name there is to choose. none: nothing to offer. */
  kind: "close" | "all" | "none";
  /** True when the names are only those found beside the rest of the search. */
  narrowed: boolean;
  /** How many different names the column holds, or null when there are too many to read. */
  total: number | null;
  spans: Span[];
  columnWraps: Wrap[];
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

/** The comparisons in a statement that ask for a name, read from DuckDB's own parse of it. */
export function readTextFilters(ast: unknown, sql: string, tables: Tables): TextFilter[] {
  const bytes = new TextEncoder().encode(sql);
  const known = tablesIn(sql, tables.map(({ name }) => name));
  const aliases = new Map(known.map((name) => [name.toLowerCase(), name]));
  const found = new Map<string, TextFilter>();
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

    const filter: TextFilter = {
      ...target,
      op,
      literals: whole.map(({ value }) => value),
      columnWraps: column.wraps,
      literalWraps: whole[0].wraps,
      spans: [{ start: whole[0].span.start, end: whole[whole.length - 1].span.end }],
      group,
    };
    const key = JSON.stringify([target, op, filter.literals, filter.columnWraps, filter.literalWraps]);
    const same = found.get(key);
    if (same) same.spans.push(...filter.spans);
    else found.set(key, filter);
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
  return [...found.values()];
}

const wrapSql = (wraps: readonly Wrap[], inner: string) => wraps.reduceRight((sql, wrap) => `${wrap}(${sql})`, inner);

/** A comparison written again from its parts. Nothing of the original text is reused. */
export function filterSql({ column, op, literals, columnWraps, literalWraps }: TextFilter) {
  const left = wrapSql(columnWraps, quoteIdentifier(column));
  const texts = literals.map((literal) => wrapSql(literalWraps, quoteStringLiteral(literal)));
  return op === "in" ? `${left} IN (${texts.join(", ")})` : `${left} ${op.toUpperCase()} ${texts[0]}`;
}

const SMALL_WORDS = new Set(["of", "the", "and", "in", "for", "de"]);
const wordsOf = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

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

function wordMatch(a: string, b: string) {
  if (a === b) return 1;
  // 3 and 4 share no meaning, and neither do 2024 and 2025.
  if (/\d/.test(a + b)) return 0;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (short.length >= 3 && long.startsWith(short) && long.length - short.length <= 3) return 0.9;
  const shared = overlap(a, b);
  return shared >= 0.6 ? shared * 0.9 : 0;
}

/** How well a name answers a search, from 0 to 1: its words in any order, its initials, or its spelling. */
export function closeness(searched: string, name: string) {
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
  const matched = asked.reduce((sum, word) => sum + Math.max(...held.map((other) => wordMatch(word, other))), 0);
  const spelling = /\d/.test(searched + name) ? 0 : overlap(asked.join(""), held.join(""));
  return Math.max(matched / asked.length, spelling >= 0.6 ? spelling : 0);
}

/** The names closest to a search, best first, or none when nothing is close. */
export function closest(searched: readonly string[], names: readonly string[]) {
  const scored = names
    .map((name) => ({ name, score: Math.max(...searched.map((text) => closeness(text, name))) }))
    .filter(({ score }) => score >= 0.5)
    // Equal scores keep the order they came in, which is most rows first; a shorter name wins before that.
    .sort((a, b) => b.score - a.score || wordsOf(a.name).length - wordsOf(b.name).length);
  return scored
    .filter(({ score }) => score >= scored[0].score - 0.25)
    .slice(0, MAX_OFFERED)
    .map(({ name }) => name);
}

/** An answer that may have come from a search that matched nothing. */
export function foundNothing({ rows, columns }: ResultTable) {
  const nothing = (cell: unknown) => cell === null || cell === 0;
  if (rows.length <= 1) return rows.length === 0 || rows[0].some(nothing);
  return columns.some((_, index) => rows.every((row) => row[index] === null));
}

const readable = (literal: string) => literal.replaceAll("%", " ").replace(/\s+/g, " ").trim();

/** For each search that matches no row at all, the names the column really has. */
export async function offerNames(run: Pick<AgentRun, "status" | "sql" | "result">, tables: Tables, deps: NameDeps): Promise<NameHint[]> {
  if (run.status !== "answered" || !run.sql || !run.result || !foundNothing(run.result)) return [];
  const filters = readTextFilters(await deps.parse(run.sql), run.sql, tables).filter(({ literals }) => literals.some(readable));

  async function rowsOf(sql: string) {
    const { outcome } = await deps.run(sql);
    return outcome.status === "ok" ? outcome.result.rows : [];
  }

  const matches = new Map<TextFilter, number>();
  for (const table of new Set(filters.map((filter) => filter.table))) {
    const own = filters.filter((filter) => filter.table === table);
    const counts = own.map((filter, at) => `COUNT(*) FILTER (WHERE ${filterSql(filter)}) AS n${at}`);
    const [row] = await rowsOf(`SELECT ${counts.join(", ")} FROM ${quoteIdentifier(table)}`);
    own.forEach((filter, at) => row && matches.set(filter, Number(row[at])));
  }

  const hints: NameHint[] = [];
  for (const filter of filters.filter((item) => matches.get(item) === 0)) {
    const beside = filters.filter(
      (other) => other.group === filter.group && other.table === filter.table && (matches.get(other) ?? 0) > 0,
    );
    const column = quoteIdentifier(filter.column);
    const rest = beside.length > 0 ? beside.map((other) => `(${filterSql(other)})`).join(" AND ") : "TRUE";
    const rows = await rowsOf(
      `SELECT ${column} AS name, COUNT(*) FILTER (WHERE ${rest}) AS beside, COUNT(*) AS n FROM ${quoteIdentifier(filter.table)} ` +
        `WHERE trim(${column}) <> '' AND length(${column}) <= ${MAX_NAME_CHARS} ` +
        `GROUP BY 1 ORDER BY beside DESC, n DESC, name LIMIT ${MAX_NAMES + 1}`,
    );
    // Inside LIKE a % would match more than the name it is part of.
    const usable = rows.slice(0, MAX_NAMES).filter(([name]) => filter.op === "in" || !String(name).includes("%"));
    const all = usable.map(([name]) => String(name));
    const together = usable.filter(([, count]) => Number(count) > 0).map(([name]) => String(name));
    const searched = filter.literals.map(readable).filter(Boolean);
    const base = {
      table: filter.table,
      column: filter.column,
      searched,
      total: rows.length > MAX_NAMES ? null : rows.length,
      spans: filter.spans,
      columnWraps: filter.columnWraps,
    };

    const narrowed = beside.length > 0 && together.length > 0;
    // A name found beside the rest of the search comes first: choosing any other would find nothing again.
    const few = narrowed ? together : all;
    const near = [few, all].map((names) => closest(searched, names)).find((names) => names.length > 0);
    if (near) hints.push({ ...base, names: near, kind: "close", narrowed: false });
    else if (few.length > 0 && few.length <= FEW_NAMES) hints.push({ ...base, names: few, kind: "all", narrowed });
    else hints.push({ ...base, names: [], kind: "none", narrowed: false });
  }
  return hints;
}

/** The same SQL with one name in place of what was searched for. Every other byte stays as it was. */
export function withName(sql: string, { spans, columnWraps }: Pick<NameHint, "spans" | "columnWraps">, name: string) {
  const change: Record<Wrap, (text: string) => string> = {
    lower: (text) => text.toLowerCase(),
    upper: (text) => text.toUpperCase(),
    trim: (text) => text.replace(/^ +| +$/g, ""),
  };
  const text = quoteStringLiteral(columnWraps.reduceRight((value, wrap) => change[wrap](value), name));
  const bytes = new TextEncoder().encode(sql);
  const decoder = new TextDecoder();
  let out = "";
  let at = 0;
  for (const { start, end } of [...spans].sort((a, b) => a.start - b.start)) {
    out += decoder.decode(bytes.subarray(at, start)) + text;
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
