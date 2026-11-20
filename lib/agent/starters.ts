import type { ColumnMeta } from "../types";

/** What a starter is meant to show. Whether the model actually does that is what gets measured. */
export type StarterIntent = "answer" | "clarify" | "unanswerable";
export type Starter = { text: string; intent: StarterIntent };

const isNumber = (type: string) => /^(U?TINYINT|U?SMALLINT|U?INTEGER|U?BIGINT|U?HUGEINT|FLOAT|DOUBLE|DECIMAL)/i.test(type);
const isText = (type: string) => /^VARCHAR/i.test(type);
const isDate = (type: string) => /^(DATE|TIMESTAMP)/i.test(type);
const looksLikeId = (name: string) => /(^|_)(id|key|code|zip|postcode)$/i.test(name);
// A date still stored as text is not a category, so it is not offered as a grouping.
const looksLikeDate = (name: string) => /(^|_)(date|dt|day|month|year|time|timestamp)$|^(date|time)/i.test(name);
const words = (name: string) => name.replace(/_+/g, " ").trim();

/** Things a table rarely records, used for the question it should not be able to answer. */
const ABSENT = ["the weather", "rainfall", "customer age", "the price of oil"];

/**
 * Five starters built from the column names alone, in this tab, with no request:
 * three the data should answer, one that should make the agent ask, one it should refuse.
 */
export function buildStarters(columns: readonly ColumnMeta[], second?: { numeric: string | null; key: string } | null): Starter[] {
  const measure = columns.find(({ name, type }) => isNumber(type) && !looksLikeId(name))?.name ?? null;
  const texts = columns.filter(({ name, type }) => isText(type) && !looksLikeDate(name));
  const groups = texts.filter(({ distinct }) => distinct === null || (distinct >= 2 && distinct <= 200));
  const group = groups[0]?.name ?? texts[0]?.name ?? columns.find(({ type }) => isText(type))?.name ?? null;
  const date = columns.find(({ type }) => isDate(type))?.name ?? null;
  const m = measure ? words(measure) : null;
  const g = group ? words(group) : null;

  const answers: string[] = [];
  if (m && g) answers.push(`Average ${m} by ${g}`);
  else if (g) answers.push(`How many rows does each ${g} have?`);
  else answers.push("How many rows are there?");
  if (date && m) answers.push(`How did ${m} change over ${words(date)}?`);
  else if (g) answers.push(`Which ${g} appears most often?`);
  if (second?.numeric && m) answers.push(`Compare ${m} with ${words(second.numeric)} for each ${words(second.key)}`);
  else if (m) answers.push(`What are the highest and lowest ${m}?`);
  else if (g) answers.push(`How many different ${g} values are there?`);

  const names = columns.map(({ name }) => words(name).toLowerCase()).join(" ");
  const absent = ABSENT.find((concept) => !concept.split(" ").some((word) => word.length > 3 && names.includes(word))) ?? ABSENT[0];

  return [
    ...answers.slice(0, 3).map((text) => ({ text, intent: "answer" as const })),
    { text: g ? `Which ${g} is the biggest?` : "Which is the biggest?", intent: "clarify" },
    { text: `Does ${absent} explain the changes in ${m ?? "the data"}?`, intent: "unanswerable" },
  ];
}

/** A clarify option becomes part of the question, so the next request says which reading was meant. */
export const withReading = (question: string, option: string) => `${question.trim().replace(/[?.]$/, "")}? I mean: ${option}.`;
