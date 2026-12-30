import { valuesInBody } from "./agent/payload";
import { quoted } from "./agent/names";
import type { Attempt, AgentRun } from "./agent/run";
import { formatCount, formatDuration } from "./format";
import { statusGlyph } from "./status";
import type { Check } from "./types";

export const EXPORT_ROW_LIMIT = 200;

/**
 * Text from the data, a column name or a question, written so that Markdown shows it instead of acting on it:
 * no links, images, HTML or table breaks can come out of a cell.
 */
export function plain(value: unknown) {
  if (value === null || value === undefined) return "NULL";
  return String(value)
    .replace(/[\\`*_[\]<>|#!~&]/g, "\\$&")
    .replaceAll("://", ":\\//")
    .replace(/\s*[\r\n]+\s*/g, " ");
}

/** A code block whose fence is longer than any run of backticks inside it, so the text cannot close it. */
export function fenced(text: string, language: string) {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  return `${fence}${language}\n${text}\n${fence}`;
}

const checkWord: Record<Check["kind"], string> = { good: "Passed", warning: "Caveat", serious: "Problem", critical: "Failed" };
const attemptWord: Record<Attempt["status"], string> = {
  ok: "Ran",
  failed: "Failed in the engine",
  refused: "Refused by the guard",
  "too-large": "Too many rows",
  "timed-out": "Stopped after 10 s",
};

/** One answer with its receipts. Failed attempts stay in it, as they do on the page (CLAUDE.md rule 10). */
export function answerToMarkdown(run: AgentRun) {
  const { result, answer, analysis } = run;
  if (!result || !answer || !analysis) return null;
  const rows = result.rows.slice(0, EXPORT_ROW_LIMIT);
  const row = (cells: readonly string[]) => `| ${cells.join(" | ")} |`;
  const leaked = run.sent.some(({ body }) => valuesInBody(String(body), result.rows.flat(), run.missing.flatMap(({ searched }) => searched)).length > 0);

  const parts = [
    `# ${plain(run.question)}`,
    plain(answer.text),
    run.shared &&
      `This was opened from a link. Whoever made the link wrote the question and the SQL. The result ${
        run.shared.matches ? "is the same as" : "**is not the same as**"
      } the one the link was made with.`,
    ...run.picked.map(
      ({ column, name, searched }) =>
        `A person chose ${plain(quoted([name]))} for ${plain(column)}, in place of ${plain(quoted(searched))}. The rest of the SQL is as the model wrote it.`,
    ),
    [
      ...run.sources
        .filter(({ table }) => run.tablesUsed.includes(table))
        .map(({ file, hash }) => `- Source: ${plain(file)}${hash ? `, fingerprint ${hash}` : ""}`),
      `- Asked: ${run.at}`,
      run.model
        ? `- Model: ${plain(run.model)}, instructions ${plain(run.promptVersion)}, ${formatCount(run.tokens)} tokens`
        : "- Model: none was asked",
      `- Time: ${formatDuration(run.ms)}`,
      `- Result fingerprint: ${analysis.resultHash}`,
    ].join("\n"),
    "## Checks",
    run.checks.map(({ kind, label, detail }) => `- ${statusGlyph[kind]} ${checkWord[kind]}: ${plain(label)}. ${plain(detail)}`).join("\n"),
    "## Fixes in force",
    run.appliedFixes.length > 0
      ? run.appliedFixes
          .map((fix) => `- ${fix.column === "*" ? "All rows" : plain(fix.column)}: ${fix.defect.replaceAll("-", " ")}. ${plain(fix.evidence)}`)
          .join("\n")
      : "None. The answer was computed on the values as loaded.",
    "## SQL",
    ...run.attempts.flatMap((attempt, index) => [
      run.attempts.length > 1 ? `Attempt ${index + 1}: ${attemptWord[attempt.status]}` : null,
      fenced(attempt.sql, "sql"),
      attempt.error && fenced(attempt.error, "text"),
    ]),
    "## Rows",
    result.rows.length > rows.length && `First ${formatCount(rows.length)} of ${formatCount(result.rows.length)} rows.`,
    [
      row(result.columns.map(({ name }) => plain(name))),
      row(result.columns.map(() => "---")),
      ...rows.map((cells) => row(cells.map(plain))),
    ].join("\n"),
    "## Sent to the model",
    run.sent.length === 0
      ? "Nothing was sent for this answer."
      : `The exact text of each request. ${leaked ? "**It holds values from the result. That is a bug, and it should be reported.**" : "It holds column names and types, and no row values."}`,
    ...run.sent.map((record) => fenced(String(record.body), "json")),
  ];
  return `${parts.filter(Boolean).join("\n\n")}\n`;
}

/** A file name from the question, safe on every system. */
export function markdownName(question: string) {
  const slug = question
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return `${slug || "answer"}.md`;
}
