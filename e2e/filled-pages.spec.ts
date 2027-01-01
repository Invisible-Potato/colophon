import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { stillIn } from "./browsers";
import { waitForBundled } from "./bundled";

// Each page used to wait with an empty area until something was asked, run or pinned.

async function axeClean(page: Page) {
  for (const colorScheme of ["dark", "light"] as const) {
    await stillIn(page, colorScheme);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }
}

test("before a question, the Analyst shows the rows that stay and the names that go, and sends nothing", async ({ page }) => {
  test.setTimeout(90_000);
  const asked: string[] = [];
  await page.route("**/api/ask", (route) => {
    asked.push(route.request().postData() ?? "");
    return route.fulfill({ status: 503, json: { error: "Not in this test." } });
  });
  await page.goto("/analyst");
  await waitForBundled(page);
  const rows = page.getByRole("region", { name: "Read in this tab: the rows" });
  await expect(rows.getByRole("table", { name: "First rows of the table" }).getByRole("row")).toHaveCount(15, { timeout: 30_000 });
  await expect(rows).toContainText("The first 14 of 247,458");
  const names = page.getByRole("region", { name: "Sent when you ask: the names" });
  await expect(names.getByRole("listitem")).toHaveCount(16);
  await axeClean(page);
  expect(asked).toEqual([]);

  // What the card says is what the request holds: the table's name, and each column's name and type in order.
  const listed = await names.getByRole("listitem").evaluateAll((items) => items.map((item) => [...item.children].map((part) => part.textContent)));
  await page.getByRole("textbox").fill("How many markets are there?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  const body = JSON.parse(asked[0]);
  expect(body.tables).toHaveLength(1);
  expect(body.tables[0].table).toBe("wfp_food_prices");
  expect(body.tables[0].schema.map(({ column, type }: { column: string; type: string }) => [column, type])).toEqual(listed);
  await expect(rows).toHaveCount(0);
});

test("SQL Lab offers queries built from the columns, and one click runs one", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/sql");
  await waitForBundled(page);
  const start = page.getByRole("region", { name: "Or start from one of these" });
  await expect(start.getByRole("button")).toHaveCount(4);
  await axeClean(page);
  await start.getByRole("button", { name: /^Rows for each admin1/ }).click();
  await expect(page.getByRole("table", { name: "Query result rows" })).toContainText("Region III", { timeout: 30_000 });
  await expect(page.getByRole("textbox")).toHaveValue(/count\(\*\) AS "rows"/);
  await expect(start).toHaveCount(0);
});

test("a clean file names the six checks that passed", async ({ page }) => {
  await page.goto("/dataset");
  await waitForBundled(page);
  const checks = page.getByRole("list", { name: "What was checked" });
  await expect(checks.getByRole("listitem")).toHaveCount(6, { timeout: 30_000 });
  await expect(checks.getByText("None found")).toHaveCount(6);
});

test("the pivot's panel follows the page beside its long table of rows", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1920, height: 922 });
  await page.goto("/pivot");
  await waitForBundled(page);
  await expect(page.getByRole("table", { name: "Rows behind the selected cell" })).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => window.scrollTo(0, 1400));
  await expect(page.getByLabel("Values: column")).toBeInViewport({ ratio: 1 });
  // Where the panel is above the table instead, it must not follow, or it would cover it.
  await page.setViewportSize({ width: 600, height: 900 });
  const panel = page.getByRole("complementary", { name: "Build the pivot" });
  await expect(panel).toHaveCSS("position", "static");
});

test("an empty dashboard slot leads to where a chart is pinned", async ({ page }) => {
  await page.goto("/dashboard");
  await waitForBundled(page);
  await expect(page.getByText("Nothing pinned.", { exact: false })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Build a pivot" }).click();
  await expect(page).toHaveURL(/\/pivot$/);
});

for (const width of [375, 700, 1024, 1366]) {
  test(`no page scrolls sideways at ${width} pixels`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/analyst");
    await waitForBundled(page);
    for (const [path, ready] of [["/analyst", "What comes with every answer"], ["/sql", "Or start from one of these"], ["/dataset", "What each column means"], ["/pivot", "rows behind this cell"], ["/dashboard", "Nothing pinned"], ["/", "What is in the workspace"]] as const) {
      await page.goto(path);
      if (path === "/dataset") await expect(page.getByRole("list", { name: "What was checked" })).toBeVisible({ timeout: 45_000 });
      else await expect(page.getByText(ready, { exact: false }).first()).toBeVisible({ timeout: 45_000 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
    }
  });
}

test("the Dashboard keeps each date of the range in one piece", async ({ page }) => {
  await page.goto("/dashboard");
  await waitForBundled(page);
  const dates = page.getByRole("main").locator("span.whitespace-nowrap").filter({ hasText: /^\d{4}-\d{2}-\d{2}$/ });
  await expect(dates).toHaveCount(2);
  // Each line a piece of text is drawn on has a box of its own.
  for (const date of await dates.all()) expect(await date.evaluate((element) => element.getClientRects().length)).toBe(1);
});
