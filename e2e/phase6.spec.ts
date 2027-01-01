import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { skipPreload } from "./bundled";
import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { stillIn } from "./browsers";

const prices = readFileSync("test/fixtures/dirty-prices.csv");
const FIXES = ["Reparse dates", "Remove row", "Convert to number", "Mark as missing", "Mark as missing", "Merge spellings", "Trim spaces"];

async function openCleaned(page: Page) {
  await page.goto("/dataset", { waitUntil: "networkidle" });
  await page.getByLabel("Choose a data file").first().setInputFiles({ name: "dirty-prices.csv", mimeType: "text/csv", buffer: prices });
  await expect(page.getByRole("heading", { name: "dirty-prices.csv", exact: true })).toBeVisible({ timeout: 45_000 });
  for (const fix of FIXES) await page.getByRole("button", { name: fix, exact: true }).first().click();
  await expect(page.getByText("7 of 7 fixed")).toBeVisible();
  await expect(page.getByText("Updating the cleaned table…")).toHaveCount(0);
}

const go = (page: Page, name: string) => page.getByRole("link", { name, exact: true }).click();

async function axeClean(page: Page) {
  for (const colorScheme of ["dark", "light"] as const) {
    await stillIn(page, colorScheme);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }
}

// These are about a file the visitor opens, so the bundled dataset was removed first.
test.beforeEach(({ page }) => skipPreload(page));

test("a pivot builds from the file's columns, and a cell opens its rows", async ({ page }) => {
  test.setTimeout(120_000);
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/")) asked.push(request.url());
  });
  await openCleaned(page);
  await go(page, "Pivot Tables");

  // Chosen from the column types: the text column as rows, the date by quarter, the number averaged.
  await expect(page.getByRole("heading", { name: "Average of price, by district and price_dt", level: 1 })).toBeVisible({ timeout: 30_000 });
  const grid = page.getByRole("region", { name: "Pivot table" });
  await expect(grid.getByRole("columnheader", { name: "2023 Q2" })).toBeVisible();
  await expect(grid.getByRole("button", { name: "Cebu, 2023 Q2: 434.05, from 3 rows" })).toBeVisible();
  await expect(grid.getByRole("button", { name: "Manila, 2023 Q2: 50.15, from 3 rows" })).toBeVisible();
  await expect(grid.getByRole("button", { name: "All rows: 242.24, from 8 rows" })).toBeVisible();

  // A cell opens the rows behind it, and so does a total.
  await grid.getByRole("button", { name: /^Davao, 2023 Q2:/ }).click();
  const behind = page.getByRole("region", { name: "Rows behind the selected cell" });
  await expect(behind.getByRole("heading", { name: "Davao × 2023 Q2" })).toBeVisible();
  await expect(behind.getByText("All 2 rows behind this cell")).toBeVisible();
  await expect(behind.getByRole("table", { name: "Rows behind the selected cell" }).getByRole("row")).toHaveCount(3);
  await grid.getByRole("button", { name: /^All rows:/ }).click();
  await expect(behind.getByText("All 8 rows behind this cell")).toBeVisible();

  // Count, a filter and no columns all recompute from the rows.
  await page.getByRole("group", { name: "How values are combined" }).getByRole("button", { name: "Count" }).click();
  await expect(grid.getByRole("button", { name: "All rows: 8, from 8 rows" })).toBeVisible();
  await page.getByLabel("Columns: column").selectOption("");
  await expect(grid.getByRole("columnheader", { name: "Value" })).toBeVisible();
  await page.getByLabel("Filter: column").selectOption("district");
  await page.getByLabel("Filter: value").selectOption("Cebu");
  await expect(grid.getByRole("button", { name: "All rows: 3, from 3 rows" })).toBeVisible();

  // Export the grid as shown.
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV", exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("dirty_prices-pivot.csv");
  const text = readFileSync((await file.path()) ?? "", "utf8");
  expect(text.split("\n")).toEqual(["district,count", "Cebu,3", "All,3"]);

  await axeClean(page);

  // Asking about a cell fills the question and sends nothing until the user asks.
  await page.getByRole("button", { name: "Ask about this cell", exact: true }).click();
  await expect(page.getByLabel("Ask the data a question.")).toHaveValue("What explains the count of rows for district Cebu?");
  expect(asked).toEqual([]);
});

test("the dashboard builds from the columns, links its queries, and keeps pins across a reload", async ({ page }) => {
  test.setTimeout(120_000);
  await openCleaned(page);
  await go(page, "Dashboard");

  const tile = (label: string) => page.getByRole("listitem").filter({ has: page.getByText(label, { exact: true }) });
  await expect(tile("Rows")).toContainText("8", { timeout: 30_000 });
  await expect(tile("Average price")).toContainText("242.24");
  await expect(tile("Different district values")).toContainText("3");
  await expect(tile("Price dt range")).toContainText("2023-04-15 to 2023-04-19");
  // One month of data cannot draw a line, and the page says so rather than drawing one point.
  await expect(page.getByText("Too few values to chart.")).toBeVisible();
  await expect(page.getByText("Average price by district, largest 8")).toBeVisible();
  await expect(page.getByText("434.05")).toBeVisible();
  await axeClean(page);

  // A tile's query opens in SQL Lab without running; a chart's rows open and run.
  await page.getByRole("button", { name: "See the query for Average price", exact: true }).click();
  await expect(page.getByLabel("query.sql")).toHaveValue('SELECT CAST(avg("price") AS DOUBLE) AS value FROM "dirty_prices"');
  await expect(page.getByRole("table", { name: "Query result rows" })).toHaveCount(0);
  await go(page, "Dashboard");
  await page.getByRole("button", { name: "See the rows for Average price by district, largest 8" }).click();
  await expect(page.getByRole("table", { name: "Query result rows" })).toContainText("434.05");

  // Pin a chart from an answer; it re-runs on the Dashboard, and survives a reload.
  await page.route("**/api/ask", (route) =>
    route.fulfill({
      json: {
        ok: true,
        reply: {
          understanding: "Rows per district",
          plan: ["Count rows per district"],
          sql: 'SELECT "district", count(*) AS n FROM "dirty_prices" GROUP BY 1 ORDER BY 2 DESC',
          tables: ["dirty_prices"],
          chart: { mark: "bar", x: "district", y: "n", rationale: "compare" },
          unanswerable: null,
          clarify: null,
        },
        model: "scripted-model",
        tokens: 10,
        ms: 5,
        promptVersion: "plan-v3",
        remaining: 20,
      },
    }),
  );
  await go(page, "Analyst");
  await page.getByLabel("Ask the data a question.").fill("How many rows per district?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await page.getByRole("button", { name: "Pin chart", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pinned", exact: true })).toBeVisible();

  await go(page, "Dashboard");
  const pinned = page.getByRole("figure", { name: "How many rows per district?" });
  await expect(pinned).toContainText("n by district", { timeout: 30_000 });
  await expect(pinned).toContainText("3 rows");

  await page.reload({ waitUntil: "networkidle" });
  await page.goto("/dataset", { waitUntil: "networkidle" });
  await page.getByLabel("Choose a data file").first().setInputFiles({ name: "dirty-prices.csv", mimeType: "text/csv", buffer: prices });
  await expect(page.getByText("7 of 7 fixed")).toBeVisible({ timeout: 45_000 });
  await go(page, "Dashboard");
  await expect(page.getByRole("figure", { name: "How many rows per district?" })).toContainText("n by district", { timeout: 30_000 });
  await page.getByRole("button", { name: "Unpin How many rows per district?" }).click();
  await expect(page.getByText("Nothing pinned.", { exact: false })).toBeVisible();
});
