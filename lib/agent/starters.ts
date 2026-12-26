import { columnRoles, words } from "../columns";
import type { ColumnMeta } from "../types";

/** What a starter is meant to show. Whether the model actually does that is what gets measured. */
export type StarterIntent = "answer" | "clarify" | "unanswerable";
export type Starter = { text: string; intent: StarterIntent };

/** Things a table rarely records, used for the question it should not be able to answer. */
const ABSENT = ["the weather", "rainfall", "customer age", "the price of oil"];

/**
 * Five starters built from the column names alone, in this tab, with no request:
 * three the data should answer, one that should make the agent ask, one it should refuse.
 *
 * An average on its own leaves open which kinds of row it covers, which the agent asks about, so the ones
 * meant to be answered say they take every row.
 */
export function buildStarters(columns: readonly ColumnMeta[], second?: { numeric: string | null; key: string } | null): Starter[] {
  const roles = columnRoles(columns);
  const m = roles.measure ? words(roles.measure) : null;
  const g = roles.group ? words(roles.group) : null;

  const answers: string[] = [];
  if (m && g) answers.push(`Average ${m} by ${g}, all rows together`);
  else if (g) answers.push(`How many rows does each ${g} have?`);
  else answers.push("How many rows are there?");
  if (roles.date && m) answers.push(`How did the average ${m} change over ${words(roles.date)}, all rows together?`);
  else if (g) answers.push(`Which ${g} appears most often?`);
  if (second?.numeric && m) answers.push(`Compare the average ${m} with ${words(second.numeric)} for each ${words(second.key)}, all rows together`);
  else if (m) answers.push(`What are the highest and lowest ${m} in the whole table?`);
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
