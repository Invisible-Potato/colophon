import { describe, expect, it } from "vitest";
import { askQuestion } from "./agent/run";
import type { GuardedResult } from "./duck/client";
import { answerToMarkdown, EXPORT_ROW_LIMIT, fenced, markdownName, plain } from "./markdown";
import type { Fix } from "./types";

const HOSTILE_CELL = "<img src=x onerror=alert(1)> | [click](javascript:alert(1)) ![x](https://example.com/p.png)\n# Heading";
const BROKEN = 'SELECT "region" FROM "prices"';
const FIXED = 'SELECT "district", count(*) AS n FROM "prices" GROUP BY 1 -- ```';

const fix: Fix = { id: "case-variants:unit", column: "unit", defect: "case-variants", evidence: "KG beside kg", affected: 3, state: "applied", sql: "" };

async function answered(rows: unknown[][]) {
  const outcomes: GuardedResult[] = [
    { status: "failed", sql: BROKEN, error: 'Binder Error: "region" not found' },
    { status: "ok", result: { columns: [{ name: "district", type: "Utf8" }, { name: "n", type: "Int64" }], rows } },
  ];
  const sql = [BROKEN, FIXED];
  return askQuestion(
    "Rows | per *district*?",
    {
      tables: [{ name: "prices", columns: [{ name: "district", type: "VARCHAR" }] }],
      join: null,
      semantics: {},
      fixes: [fix, { ...fix, id: "case-variants:x", column: "x", state: "undone" }],
      datasetHash: "0123456789abcdef",
      recipeId: null,
      fixesApplied: 1,
      sources: [{ file: "prices.csv", table: "prices", hash: "0123456789abcdef" }],
    },
    {
      post: async () => ({
        ok: true,
        reply: { understanding: "u", plan: ["Count"], sql: sql.shift() ?? "", tables: ["prices"], chart: null, clarify: null, unanswerable: null },
        model: "test-model",
        tokens: 5,
        ms: 1,
        promptVersion: "plan-v3",
        remaining: 1,
      }),
      run: async () => ({ outcome: outcomes.shift() as GuardedResult, ms: 1 }),
    },
  );
}

describe("an answer saved as Markdown", () => {
  it("keeps the question, answer, checks, fixes, both attempts, the rows and the exact text sent", async () => {
    const run = await answered([["Manila", 4], ["Cebu", 2]]);
    const text = String(answerToMarkdown(run));
    expect(text).toContain("# Rows \\| per \\*district\\*?");
    expect(text).toContain("Highest n: Manila at 4. Lowest: Cebu at 2.");
    expect(text).toContain("- unit: case variants. KG beside kg");
    expect(text).not.toContain("- x: case variants");
    expect(text).toContain(`Attempt 1: Failed in the engine\n\n\`\`\`sql\n${BROKEN}`);
    expect(text).toContain("Attempt 2: Ran");
    expect(text).toContain("| Manila | 4 |");
    expect(run.sent).toHaveLength(2);
    for (const { body } of run.sent) expect(text).toContain(String(body));
    expect(text).toContain("- ✓ Passed: ");
  });

  it("shows hostile cells as text", async () => {
    const text = String(answerToMarkdown(await answered([[HOSTILE_CELL, 1], ["b", 2]])));
    const line = text.split("\n").find((item) => item.includes("onerror")) ?? "";
    expect(line).toContain("\\<img");
    expect(text).not.toMatch(/(^|[^\\])<img/);
    expect(text).not.toMatch(/(^|[^\\])\[click\]/);
    expect(text).not.toContain("https://example.com");
    expect(text).not.toMatch(/^# Heading/m);
    // Three unescaped pipes: the row's own edges and its one divider.
    expect(text.split("\n").find((item) => item.startsWith("| \\<img"))?.match(/(?<!\\)\|/g)).toHaveLength(3);
  });

  it("does not let text close its own code block", () => {
    expect(fenced("a ``` b", "sql")).toBe("````sql\na ``` b\n````");
    expect(fenced("plain", "sql")).toBe("```sql\nplain\n```");
  });

  it("says how many rows it left out", async () => {
    const text = String(answerToMarkdown(await answered(Array.from({ length: EXPORT_ROW_LIMIT + 5 }, (_, i) => [`d${i}`, i]))));
    expect(text).toContain("First 200 of 205 rows.");
    expect(text).not.toContain("| d204 |");
  });

  it("names the file safely", () => {
    expect(markdownName("../../Précio <b>of</b> rice?")).toBe("precio-b-of-b-rice.md");
    expect(markdownName("???")).toBe("answer.md");
    expect(plain(null)).toBe("NULL");
  });
});
