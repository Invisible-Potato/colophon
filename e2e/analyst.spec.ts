import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";

// The model is scripted here so the test is repeatable and spends no quota. Everything else is
// real: the payload builder, the guard, DuckDB, the repair loop and the record it leaves.
const FIXTURE = "test/fixtures/dirty-prices.csv";
const bytes = readFileSync(FIXTURE);
const FIXTURE_VALUES = ["Manila", "Cebu", "Davao", "1,204.50", "48.20", "15/04/2023", "TOTAL", "-999"];

const BROKEN = 'SELECT "region", avg("price") AS mean_price FROM "dirty_prices" GROUP BY 1';
const FIXED = 'SELECT "unit", count(*) AS n FROM "dirty_prices" GROUP BY 1 ORDER BY 1';

const reply = (sql: string, extra: Record<string, unknown> = {}) => ({
  ok: true,
  reply: {
    understanding: "Count the rows for each unit",
    plan: ["Group the rows by unit", "Count each group"],
    sql,
    tables: ["dirty_prices"],
    chart: null,
    unanswerable: null,
    clarify: null,
    ...extra,
  },
  model: "scripted-model",
  tokens: 120,
  ms: 5,
  promptVersion: "plan-v1",
  remaining: 24,
});

async function scriptModel(page: Page, replies: object[]) {
  const bodies: string[] = [];
  await page.route("**/api/ask", async (route: Route) => {
    bodies.push(route.request().postData() ?? "");
    const next = replies.shift();
    await route.fulfill({ json: next ?? { ok: false, error: "No scripted reply left." } });
  });
  return bodies;
}

async function openFixture(page: Page) {
  await page.goto("/dataset", { waitUntil: "networkidle" });
  await page.getByLabel("Choose a data file").first().setInputFiles({ name: "dirty-prices.csv", mimeType: "text/csv", buffer: bytes });
  await expect(page.getByRole("heading", { name: "dirty-prices.csv", exact: true })).toBeVisible({ timeout: 45_000 });
}

async function ask(page: Page, question: string) {
  await page.getByRole("link", { name: "Analyst", exact: true }).click();
  await page.getByLabel("Ask the data a question.").fill(question);
  await page.getByRole("button", { name: "Ask", exact: true }).click();
}

test("a failed query repairs itself and both steps stay in the record", async ({ page }) => {
  test.setTimeout(90_000);
  await openFixture(page);
  await page.getByRole("button", { name: "Merge spellings", exact: true }).click();
  await expect(page.getByText("1 of 7 fixed")).toBeVisible();
  await expect(page.getByText("Updating the cleaned table…")).toHaveCount(0);

  const bodies = await scriptModel(page, [reply(BROKEN), reply(FIXED)]);
  await ask(page, "How many rows does each unit have?");

  const card = page.getByRole("article", { name: "How many rows does each unit have?" });
  const steps = card.getByRole("list", { name: "Agent steps" });
  // KG, once the spellings are merged, plus the empty unit on the total row.
  await expect(card.getByText("2 rows from dirty_prices", { exact: false })).toBeVisible({ timeout: 30_000 });

  // Step 4 keeps its failure, and the repair sits beside it.
  const step = (label: string) => steps.getByRole("listitem").filter({ has: page.getByText(label, { exact: true }) });
  await expect(step("Run")).toContainText('"region"');
  await expect(step("Repair")).toContainText("Re-ran clean after 1 repair");
  await expect(card.getByText("computed after 1 fix", { exact: false })).toBeVisible();

  // Both statements are in the record, the failed one first.
  await expect(card.getByRole("tab", { name: "SQL 2 attempts" })).toBeVisible();
  await expect(card.getByText("Attempt 1: Failed in the engine", { exact: false })).toBeVisible();
  await expect(card.getByText("Attempt 2: Ran", { exact: false })).toBeVisible();

  // The cleaned view answered: the three spellings of KG are one value now.
  await card.getByRole("tab", { name: /^Rows/ }).click();
  await expect(card.getByRole("table", { name: "Rows behind the answer" })).toContainText("KG");

  // The Sent tab shows the exact bytes, and none of them is a row value.
  expect(bodies).toHaveLength(2);
  await card.getByRole("tab", { name: /^Sent/ }).click();
  await expect(card.getByText("Request 1 of 2 · plan", { exact: false })).toBeVisible();
  await expect(card.getByText("Request 2 of 2 · repair", { exact: false })).toBeVisible();
  const shown = await card.locator("pre").allTextContents();
  expect(shown.slice(0, 2)).toEqual(bodies);
  for (const body of bodies) {
    expect(JSON.parse(body).rows_included).toBe(0);
    for (const value of FIXTURE_VALUES) expect(body).not.toContain(value);
  }
  expect(JSON.parse(bodies[1])).toMatchObject({ purpose: "repair", attempt: 1, failed_sql: BROKEN });
  await expect(card.getByText("may be used by the model provider", { exact: false })).toBeVisible();

  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }
});

test("a guard refusal is repaired like an engine error", async ({ page }) => {
  test.setTimeout(60_000);
  await openFixture(page);
  const bodies = await scriptModel(page, [reply('DELETE FROM "dirty_prices"'), reply(FIXED)]);
  await ask(page, "Units?");
  const card = page.getByRole("article", { name: "Units?" });
  await expect(card.getByText("Re-ran clean after 1 repair", { exact: false })).toBeVisible({ timeout: 30_000 });
  expect(JSON.parse(bodies[1]).engine_error).toContain("Refused by the guard");
  await page.getByRole("link", { name: "SQL Lab", exact: true }).click();
  await page.getByLabel("query.sql").fill("SELECT count(*) AS n FROM dirty_prices");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByRole("table", { name: "Query result rows" })).toContainText("9");
});

test("clarify, unanswerable and a refusal from the server each stop without running SQL", async ({ page }) => {
  test.setTimeout(60_000);
  await openFixture(page);
  await scriptModel(page, [
    reply("", { clarify: { question: "Busiest by rows or by stock?", options: ["Rows", "Stock"] } }),
    reply("", { unanswerable: { missing: "rainfall", nearest: "Which unit appears most?" } }),
    { ok: false, error: "Daily limit reached: 25 model requests a day, and a repair counts as one." },
  ]);

  await ask(page, "Which district is busiest?");
  await expect(page.getByText("Busiest by rows or by stock?", { exact: true })).toBeVisible();
  await expect(page.getByText("Stopped to ask: Busiest by rows or by stock?")).toBeVisible();
  await page.getByLabel("Ask the data a question.").fill("Does rainfall matter?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText("Missing: rainfall", { exact: false })).toBeVisible();
  await page.getByLabel("Ask the data a question.").fill("One more?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText("Daily limit reached: 25 model requests a day", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("No SQL was written and nothing was run.")).toBeVisible();
});

test.describe("the ask route refuses before it spends anything", () => {
  const valid = {
    purpose: "plan",
    question: "q",
    table: "t",
    schema: [{ column: "a", type: "VARCHAR" }],
    semantics: {},
    rows_included: 0,
  };

  for (const [name, body, status] of [
    ["a body with rows", JSON.stringify({ ...valid, rows: [["Manila"]] }), 400],
    ["a body claiming rows", JSON.stringify({ ...valid, rows_included: 3 }), 400],
    ["sample values in the schema", JSON.stringify({ ...valid, schema: [{ column: "a", type: "VARCHAR", sample: "x" }] }), 400],
    ["text that is not JSON", "question=hello", 400],
    ["an oversized body", JSON.stringify({ ...valid, question: "x".repeat(40_000) }), 413],
  ] as const) {
    test(`refuses ${name}`, async ({ request }) => {
      const response = await request.post("/api/ask", { data: body, headers: { "Content-Type": "application/json" } });
      expect(response.status()).toBe(status);
      expect((await response.json()).ok).toBe(false);
    });
  }
});
