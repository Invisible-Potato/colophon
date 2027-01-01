import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { skipPreload } from "./bundled";
import type { Page } from "@playwright/test";
import { expect, test } from "./test";

// The model is scripted so the tests are repeatable and spend no quota. The payloads, the guard,
// DuckDB, the join proposal and the record are all real.
const prices = readFileSync("test/fixtures/dirty-prices.csv");
const people = readFileSync("test/fixtures/district-population.csv");
const VALUES = ["Manila", "Cebu", "Davao", "Iloilo", "1846513", "1,204.50", "15/04/2023", "TOTAL"];

type Body = {
  purpose: string;
  question?: string;
  tables: { table: string }[];
  join: Record<string, string> | null;
  semantics?: Record<string, string>;
};

const plan = (sql: string, extra: Record<string, unknown> = {}) => ({
  ok: true,
  reply: {
    understanding: "Scripted",
    plan: ["Scripted step"],
    sql,
    tables: ["dirty_prices"],
    chart: null,
    unanswerable: null,
    clarify: null,
    ...extra,
  },
  model: "scripted-model",
  tokens: 100,
  ms: 5,
  promptVersion: "plan-v3",
  remaining: 20,
});

async function scriptModel(page: Page, answer: (body: Body) => object) {
  const bodies: string[] = [];
  await page.route("**/api/ask", async (route) => {
    const text = route.request().postData() ?? "";
    bodies.push(text);
    await route.fulfill({ json: answer(JSON.parse(text) as Body) });
  });
  return bodies;
}

async function openPrices(page: Page) {
  await page.goto("/dataset", { waitUntil: "networkidle" });
  await page.getByLabel("Choose a data file").first().setInputFiles({ name: "dirty-prices.csv", mimeType: "text/csv", buffer: prices });
  await expect(page.getByRole("heading", { name: "dirty-prices.csv", exact: true })).toBeVisible({ timeout: 45_000 });
}

const toAnalyst = (page: Page) => page.getByRole("link", { name: "Analyst", exact: true }).click();
const askButton = (page: Page) => page.getByRole("button", { name: "Ask", exact: true });

function expectNoValues(bodies: readonly string[]) {
  for (const body of bodies) for (const value of VALUES) expect(body).not.toContain(value);
}

// These are about a file the visitor opens, so the bundled dataset was removed first.
test.beforeEach(({ page }) => skipPreload(page));

test("all three outcomes are reachable from the starter chips", async ({ page }) => {
  test.setTimeout(90_000);
  await openPrices(page);
  const bodies = await scriptModel(page, ({ question = "" }) => {
    if (question.includes("I mean:")) return plan('SELECT "district", count(*) AS n FROM "dirty_prices" GROUP BY 1 ORDER BY 2 DESC');
    if (question.includes("biggest")) {
      return plan("", { clarify: { question: "Biggest by number of rows, or by stock?", options: ["By number of rows", "By stock"] } });
    }
    if (question.includes("weather")) {
      return plan("", { unanswerable: { missing: "weather data", nearest: "Average stock by district" } });
    }
    return plan('SELECT "district", avg("stock") AS mean_stock FROM "dirty_prices" GROUP BY 1');
  });
  await toAnalyst(page);

  // Five starters built from the columns: three to answer, one to clarify, one to refuse.
  const chips = page.locator("form").getByRole("button").filter({ hasNotText: /^Ask/ });
  await expect(chips).toHaveCount(5);

  // Clarify, then choose a reading, which asks again with it added.
  await page.getByRole("button", { name: /should ask: Which district is the biggest\?/ }).click();
  await expect(page.getByLabel("Ask the data a question.")).toHaveValue("Which district is the biggest?");
  await askButton(page).click();
  const clarify = page.getByRole("article", { name: "Which district is the biggest?", exact: true });
  await expect(clarify.getByText("Biggest by number of rows, or by stock?", { exact: true })).toBeVisible({ timeout: 30_000 });
  await clarify.getByRole("button", { name: "By number of rows" }).click();
  const chosen = page.getByRole("article", { name: "Which district is the biggest? I mean: By number of rows." });
  await expect(chosen.getByText(/^Source: /)).toBeVisible({ timeout: 30_000 });

  // Unanswerable, then the nearest question it can answer.
  await page.getByRole("button", { name: /should refuse: Does the weather explain/ }).click();
  await askButton(page).click();
  const refused = page.getByRole("article", { name: "Does the weather explain the changes in stock?" });
  await expect(refused.getByText("Missing: weather data", { exact: false })).toBeVisible({ timeout: 30_000 });
  await refused.getByRole("button", { name: "Average stock by district" }).click();
  const nearest = page.getByRole("article", { name: "Average stock by district", exact: true });
  await expect(nearest.getByText(/^Source: /)).toBeVisible({ timeout: 30_000 });

  expect(bodies.map((body) => JSON.parse(body).question)).toEqual([
    "Which district is the biggest?",
    "Which district is the biggest? I mean: By number of rows.",
    "Does the weather explain the changes in stock?",
    "Average stock by district",
  ]);
  expectNoValues(bodies);
});

test("a two-table question answers, on a key proposed from the values", async ({ page }) => {
  test.setTimeout(90_000);
  await openPrices(page);
  await page.getByLabel("Choose a second data file").setInputFiles({ name: "district-population.csv", mimeType: "text/csv", buffer: people });

  // Proposed in this tab: district and province share three values, though their names differ.
  await expect(page.getByText("a.district = b.province", { exact: false })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText("3 of 5 province values match a district exactly", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Confirm key", exact: true }).click();
  await expect(page.getByText("Key confirmed")).toBeVisible();
  await expect(
    page.getByText("3 of 9 rows in dirty_prices and 2 of 5 in district_population have no match on this key", { exact: false }),
  ).toBeVisible();

  const joined =
    'SELECT p."district", count(*) AS price_rows, max(o."population") AS population FROM "dirty_prices" p JOIN "district_population" o ON p."district" = o."province" GROUP BY 1 ORDER BY 1';
  const bodies = await scriptModel(page, () => plan(joined, { tables: ["dirty_prices", "district_population"] }));
  await toAnalyst(page);
  await page.getByLabel("Ask the data a question.").fill("How many price rows and what population does each district have?");
  await askButton(page).click();

  const card = page.getByRole("article", { name: "How many price rows and what population does each district have?" });
  await expect(card.getByText("Source: dirty_prices joined with district_population")).toBeVisible({ timeout: 30_000 });
  await card.getByRole("tab", { name: /^Checks/ }).click();
  await expect(card.getByRole("tabpanel")).toContainText("The join leaves rows out");

  const body = JSON.parse(bodies[0]) as Body;
  expect(body.tables.map(({ table }) => table)).toEqual(["dirty_prices", "district_population"]);
  expect(body.join).toEqual({
    left_table: "dirty_prices",
    left_column: "district",
    right_table: "district_population",
    right_column: "province",
  });
  expectNoValues(bodies);

  // SQL Lab can read both tables' views, and neither raw table.
  await page.getByRole("link", { name: "SQL Lab", exact: true }).click();
  await expect(page.getByRole("complementary").getByText("district_population", { exact: true })).toBeVisible();
  await page.getByLabel("query.sql").fill("SELECT count(*) AS n FROM district_population");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByRole("table", { name: "Query result rows" })).toContainText("5");
  await page.getByLabel("query.sql").fill("SELECT * FROM district_population_raw");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText("Refused before it ran")).toBeVisible();
});

test("meanings are suggested from names alone, confirmed, remembered and sent only when confirmed", async ({ page }) => {
  test.setTimeout(90_000);
  await openPrices(page);
  const bodies = await scriptModel(page, (body) =>
    body.purpose === "meanings"
      ? {
          ok: true,
          meanings: [
            { column: "price", meaning: "Retail price of the item" },
            { column: "unit", meaning: "Unit the price is quoted in" },
            { column: "stock", meaning: "Units in stock" },
          ],
          model: "scripted-model",
          tokens: 50,
          ms: 5,
          promptVersion: "meanings-v1",
          remaining: 19,
        }
      : plan('SELECT "unit", sum("stock") AS stock FROM "dirty_prices" GROUP BY 1'),
  );

  await page.getByRole("button", { name: "Suggest meanings", exact: true }).click();
  await expect(page.getByText("Retail price of the item")).toBeVisible({ timeout: 30_000 });
  const meaningsBody = JSON.parse(bodies[0]);
  expect(meaningsBody.purpose).toBe("meanings");
  expect(Object.keys(meaningsBody).sort()).toEqual(["purpose", "rows_included", "tables"]);
  await page.getByText("See what was sent", { exact: false }).click();

  await page.getByRole("button", { name: "Confirm price", exact: true }).click();
  await page.getByRole("button", { name: "Edit unit", exact: true }).click();
  await page.getByLabel("Meaning of unit").fill("Unit of sale, such as KG");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("2 of 5 confirmed")).toBeVisible();

  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);

  // Remembered for these bytes.
  await page.reload({ waitUntil: "networkidle" });
  await page.getByLabel("Choose a data file").first().setInputFiles({ name: "dirty-prices.csv", mimeType: "text/csv", buffer: prices });
  await expect(page.getByText("2 of 5 confirmed")).toBeVisible({ timeout: 45_000 });

  // Only the confirmed meanings go out, and an answer using an unconfirmed column says so.
  await toAnalyst(page);
  await page.getByLabel("Ask the data a question.").fill("Total stock by unit?");
  await askButton(page).click();
  const card = page.getByRole("article", { name: "Total stock by unit?" });
  await expect(card.getByRole("tab", { name: /^Checks/ })).toBeVisible({ timeout: 30_000 });
  await card.getByRole("tab", { name: /^Checks/ }).click();
  await expect(card.getByRole("tabpanel")).toContainText("Unconfirmed column meaning");
  await expect(card.getByRole("tabpanel")).toContainText("Uses stock");
  expect(JSON.parse(bodies.at(-1) ?? "{}").semantics).toEqual({
    price: "Retail price of the item",
    unit: "Unit of sale, such as KG",
  });
});
