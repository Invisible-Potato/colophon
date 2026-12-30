import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { skipPreload } from "./bundled";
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

// These are about a file the visitor opens, so the bundled dataset was removed first.
test.beforeEach(({ page }) => skipPreload(page));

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
  await expect(card.getByText("2 rows. Written in this tab from the result.", { exact: false })).toBeVisible({ timeout: 30_000 });

  // Step 4 keeps its failure, and the repair sits beside it.
  const step = (label: string) => steps.getByRole("listitem").filter({ has: page.getByText(label, { exact: true }) });
  await expect(step("Run")).toContainText('"region"');
  await expect(step("Repair")).toContainText("Re-ran clean after 1 repair");
  await expect(card.getByText("Computed after 1 fix.", { exact: false })).toBeVisible();

  // Both statements are in the record, the failed one first.
  await card.getByRole("tab", { name: "SQL 2 attempts" }).click();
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
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }
});

test("the answer card: a written answer, figures that open their rows, checks and a bar chart", async ({ page }) => {
  test.setTimeout(60_000);
  await openFixture(page);
  await page.getByRole("button", { name: "Merge spellings", exact: true }).click();
  await expect(page.getByText("Updating the cleaned table…")).toHaveCount(0);
  await scriptModel(page, [
    reply(FIXED, { chart: { mark: "bar", x: "unit", y: "n", rationale: "compare units" } }),
  ]);
  await ask(page, "How many rows does each unit have?");
  const card = page.getByRole("article", { name: "How many rows does each unit have?" });

  // Written here from the result: the merged KG has 8 rows, and the total row's empty unit has 1.
  const answer = card.locator("p").filter({ hasText: "Highest n:" });
  await expect(answer).toBeVisible({ timeout: 30_000 });
  await expect(answer).toHaveText("Highest n: KG at 8. Lowest: (empty) at 1.");
  const steps = card.getByRole("list", { name: "Agent steps" });
  await expect(steps).toContainText("Written in this tab from the result. Nothing was sent");

  // A figure in the sentence opens the Rows tab with its row marked.
  await card.getByRole("button", { name: "1, show the row behind this figure" }).first().click();
  const rows = card.getByRole("table", { name: "Rows behind the answer" });
  await expect(rows.locator('tr[aria-current="true"]')).toHaveCount(1);
  await expect(rows.locator('tr[aria-current="true"]')).toContainText("NULL");

  // The bar chart is the board's bar list, and its figures open rows too.
  await card.getByRole("tab", { name: "Answer" }).click();
  await expect(card.getByRole("figure")).toContainText("n by unit");
  await card.getByRole("button", { name: "KG: 8, show the row behind this figure" }).click();
  await expect(rows.locator('tr[aria-current="true"]')).toContainText("KG");

  // The checks ran, and the open total-row defect is a caveat on a count.
  await card.getByRole("tab", { name: /^Checks/ }).click();
  const panel = card.getByRole("tabpanel");
  await expect(panel).toContainText("Result is non-empty");
  await expect(panel).toContainText("Open defect in all rows");
  await expect(card.getByRole("tab", { name: /^Checks \d+✓? passed/ })).toBeVisible();

  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }
});

test("a date series reads as a change and draws as a line", async ({ page }) => {
  test.setTimeout(60_000);
  await openFixture(page);
  await page.getByRole("button", { name: "Reparse dates", exact: true }).click();
  await expect(page.getByText("Updating the cleaned table…")).toHaveCount(0);
  const series = 'SELECT "price_dt", count(*) AS n FROM "dirty_prices" WHERE "price_dt" IS NOT NULL GROUP BY 1 ORDER BY 1';
  await scriptModel(page, [reply(series, { chart: { mark: "line", x: "price_dt", y: "n", rationale: "rows over time" } })]);
  await ask(page, "How many prices were recorded each day?");
  const card = page.getByRole("article", { name: "How many prices were recorded each day?" });

  await expect(card.locator("p").filter({ hasText: "n went from" })).toHaveText(
    "n went from 2 on 2023-04-15 to 1 on 2023-04-19, down 50.0%.",
    { timeout: 30_000 },
  );
  const chart = card.getByRole("img", { name: "n by price_dt" });
  await expect(chart).toBeVisible({ timeout: 15_000 });
  await expect(card.getByRole("tabpanel")).toBeVisible();

  // Switching theme draws the chart again with that theme's colours.
  const before = await chart.innerHTML();
  await page.getByRole("button", { name: /^Switch to (light|dark) theme$/i }).click();
  await expect.poll(async () => chart.innerHTML()).not.toBe(before);
  await expect(card.getByRole("tab", { name: /^Checks/ })).toBeVisible();
  await card.getByRole("tab", { name: /^Checks/ }).click();
  await expect(card.getByRole("tabpanel")).toContainText("Dates fall inside the data");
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
    { ok: false, error: "Daily limit reached: 25 model requests a day, and a repair or a look for other names counts as one." },
  ]);

  await ask(page, "Which district is busiest?");
  await expect(page.getByText("Busiest by rows or by stock?", { exact: true })).toBeVisible();
  await expect(page.getByText("Stopped to ask: Busiest by rows or by stock?")).toBeVisible();
  await page.getByLabel("Ask the data a question.").fill("Does rainfall matter?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("article").getByText("Missing: rainfall", { exact: false })).toBeVisible();
  // Said to a screen reader too, since the card appears without moving focus.
  await expect(page.getByRole("status").filter({ hasText: "Missing: rainfall" })).toBeAttached();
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

test("a search that finds nothing offers the names the data has, and choosing one asks no model", async ({ page }) => {
  test.setTimeout(60_000);
  await openFixture(page);
  const WRONG = `SELECT count(*) AS n FROM "dirty_prices" WHERE "district" ILIKE '%Manilla%' AND "unit" IN ('piece', 'pc')`;
  const bodies = await scriptModel(page, [reply(WRONG)]);
  await ask(page, "How many rows does Manilla have by the piece?");

  const cards = page.getByRole("article", { name: "How many rows does Manilla have by the piece?" });
  await expect(cards.getByText("No row has “Manilla” in district.")).toBeVisible({ timeout: 30_000 });
  await expect(cards.getByText("No row has “piece” or “pc” in unit.")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Names from your data are offered instead." })).toHaveCount(1);
  // The file spells it two ways, and the space at the end of one is made visible.
  await expect(cards.getByRole("button", { name: "“Manila ”", exact: true })).toBeVisible();

  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }

  // The first choice still finds nothing, so the other wrong name is offered in its turn.
  await cards.getByRole("button", { name: "Manila", exact: true }).click();
  await expect(cards).toHaveCount(2);
  const newest = cards.first();
  await expect(newest.getByText("You chose “Manila” for district, in place of “Manilla”.")).toBeVisible();
  await expect(newest.getByText("No row has “piece” or “pc” in unit.")).toBeVisible();
  await newest.getByRole("button", { name: "KG", exact: true }).click();
  await expect(cards).toHaveCount(3);
  await expect(newest.getByText("You chose “KG” for unit, in place of “piece” or “pc”.")).toBeVisible();
  await newest.getByRole("tab", { name: "SQL" }).click();
  await expect(newest.locator("pre").first()).toHaveText(
    `SELECT count(*) AS n FROM "dirty_prices" WHERE "district" ILIKE 'Manila' AND "unit" IN ('KG')`,
  );
  await newest.getByRole("tab", { name: /^Rows/ }).click();
  await expect(newest.getByRole("table", { name: "Rows behind the answer" })).toContainText("2");

  // One request in all, sent before any name was known. The empty answer is still on the page.
  expect(bodies).toHaveLength(1);
  for (const value of FIXTURE_VALUES) expect(bodies[0]).not.toContain(value);
  await newest.getByRole("tab", { name: /^Sent/ }).click();
  await expect(newest.getByText("the name you chose was not either", { exact: false })).toBeVisible();
  await expect(cards.last().getByText("No row has “Manilla” in district.")).toBeVisible();
});

test("when nothing is close, the model is asked for other names, and one of them leads to the data's own", async ({ page }) => {
  test.setTimeout(60_000);
  const cities = ["Vienna", "Prague", "Lisbon", "Warsaw", "Athens", "Copenhagen", "Bucharest", "Dublin"];
  await page.goto("/dataset", { waitUntil: "networkidle" });
  const csv = ["city,visits", ...cities.map((city, at) => `${city},${at + 11}`)].join("\n");
  await page.getByLabel("Choose a data file").first().setInputFiles({ name: "visits.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByRole("heading", { name: "visits.csv", exact: true })).toBeVisible({ timeout: 45_000 });

  const looked = (other_names: string[]) => ({ ok: true, found: [{ looked_for: "", other_names }], model: "scripted-model", tokens: 30, ms: 5, promptVersion: "names-v1", remaining: 22 });
  const sql = (name: string) => `SELECT sum("visits") AS n FROM "visits" WHERE lower("city") = '${name}'`;
  const bodies = await scriptModel(page, [
    reply(sql("wien"), { tables: ["visits"] }),
    looked(["Vienna", "Vienne"]),
    reply(sql("oslo"), { tables: ["visits"] }),
    looked(["Kristiania"]),
    reply(sql("roma"), { tables: ["visits"] }),
  ]);

  await ask(page, "How many visits did Wien have?");
  const cards = page.getByRole("article", { name: "How many visits did Wien have?" });
  await expect(cards.getByText("The model says it is also called “Vienna”. In city:")).toBeVisible({ timeout: 30_000 });
  await expect(cards.getByText("The request for other names is under Sent.", { exact: false })).toBeVisible();
  await expect(cards.getByText("150 tokens", { exact: false }).first()).toBeVisible();
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }

  // Both requests are shown as the exact text sent, and neither holds a city from the file.
  await cards.getByRole("tab", { name: /^Sent/ }).click();
  await expect(cards.getByText("Request 2 of 2 · names", { exact: false })).toBeVisible();
  await expect(cards.locator("pre").nth(1)).toHaveText(bodies[1]);
  expect(JSON.parse(bodies[1])).toMatchObject({ purpose: "names", looked_for: [{ table: "visits", column: "city", text: ["wien"] }], rows_included: 0 });
  for (const city of cities) for (const body of bodies) expect(body).not.toContain(city);

  await cards.getByRole("tab", { name: "Answer" }).click();
  await cards.getByRole("button", { name: "Vienna", exact: true }).click();
  await expect(cards).toHaveCount(2);
  await expect(cards.first().getByText("You chose “Vienna” for city, in place of “wien”.")).toBeVisible();
  await expect(cards.first().getByText("11", { exact: false }).first()).toBeVisible();
  expect(bodies).toHaveLength(2);

  // The data does not have this one by any name, and the card says so.
  await ask(page, "How many visits did Oslo have?");
  await expect(page.getByText("The model was asked for other names for it, and the data has none of them.")).toBeVisible({ timeout: 30_000 });

  // The second request can fail. The answer stands, and the reason is shown.
  await ask(page, "How many visits did Roma have?");
  await expect(page.getByText("The model could not be asked for other names. No scripted reply left.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("article")).toHaveCount(4);
});
