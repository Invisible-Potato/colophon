import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { skipPreload } from "./bundled";
import { expect, test, type Page } from "@playwright/test";

const FIXTURE = "test/fixtures/dirty-prices.csv";
const bytes = readFileSync(FIXTURE);
const ACTIONS = [
  "Reparse dates",
  "Remove row",
  "Convert to number",
  "Mark as missing",
  "Mark as missing",
  "Merge spellings",
  "Trim spaces",
];

const asFile = (name: string, buffer: Buffer = bytes) => ({ name, mimeType: "text/csv", buffer });

async function open(page: Page, file: ReturnType<typeof asFile>) {
  await page.getByLabel("Choose a data file").first().setInputFiles(file);
  await expect(page.getByRole("heading", { name: file.name, exact: true })).toBeVisible({ timeout: 45_000 });
}

async function start(page: Page, file = asFile("dirty-prices.csv")) {
  await page.goto("/dataset", { waitUntil: "networkidle" });
  await open(page, file);
}

const settled = (page: Page) => expect(page.getByText("Updating the cleaned table…")).toHaveCount(0);

async function applyAll(page: Page) {
  for (const action of ACTIONS) {
    await page.getByRole("button", { name: action, exact: true }).first().click();
  }
  await expect(page.getByText("7 of 7 fixed")).toBeVisible();
  await settled(page);
}

const undoRow = (page: Page, text: string) =>
  page.getByRole("listitem").filter({ hasText: text }).getByRole("button", { name: "Undo", exact: true }).click();

async function query(page: Page, sql: string) {
  await page.getByLabel("query.sql").fill(sql);
  await page.getByRole("button", { name: "Run", exact: true }).click();
  return page.getByRole("table", { name: "Query result rows" });
}

const goTo = (page: Page, name: string) => page.getByRole("link", { name, exact: true }).click();

// These are about a file the visitor opens, so the bundled dataset was removed first.
test.beforeEach(({ page }) => skipPreload(page));

test("a defect is detected, fixed, undone, and replayed after a reload", async ({ page }) => {
  test.setTimeout(120_000);
  await start(page);

  await expect(page.getByText("0 of 7 fixed")).toBeVisible();
  await expect(page.getByText("15/04/2023 beside 2023-04-15")).toBeVisible();
  await expect(page.getByText("KG 5 · kg 2 · Kg 1")).toBeVisible();
  await expect(page.getByText("Sample data.")).toHaveCount(0);

  await applyAll(page);
  await expect(page.getByText("9 rows in the file, 8 after fixes.")).toBeVisible();
  const profile = page.getByRole("table", { name: "Column profile" });
  await expect(profile.getByRole("row", { name: /^price DOUBLE/ })).toBeVisible();
  await expect(profile.getByRole("row", { name: /^price_dt DATE/ })).toBeVisible();

  await page.getByRole("link", { name: "Open SQL Lab" }).click();
  let result = await query(
    page,
    "SELECT count(*) AS n, round(sum(price), 2) AS total, count(DISTINCT unit) AS units FROM dirty_prices",
  );
  await expect(result.getByRole("row").nth(1)).toHaveText(/8\s*1453\.45\s*1/);

  await goTo(page, "Dataset");
  await undoRow(page, "would double every sum");
  await expect(page.getByText("6 of 7 fixed")).toBeVisible();
  await settled(page);
  await goTo(page, "SQL Lab");
  result = await query(page, "SELECT count(*) AS n FROM dirty_prices");
  await expect(result).toContainText("9");

  await page.reload({ waitUntil: "networkidle" });
  await page.goto("/dataset", { waitUntil: "networkidle" });
  await open(page, asFile("dirty-prices.csv"));
  await expect(page.getByText("6 of 7 fixed")).toBeVisible();
  await expect(page.getByText("Reapplied 6 fixes you made earlier on this exact file.")).toBeVisible();
  await page.getByRole("link", { name: "Open SQL Lab" }).click();
  result = await query(page, "SELECT count(DISTINCT unit) AS units, typeof(any_value(price)) AS kind FROM dirty_prices");
  await expect(result.getByRole("row").nth(1)).toHaveText(/1\s*DOUBLE/);

  await goTo(page, "Dataset");
  await page.getByRole("button", { name: "Undo all", exact: true }).click();
  await expect(page.getByText("0 of 7 fixed")).toBeVisible();
  await settled(page);
  await page.reload({ waitUntil: "networkidle" });
  await open(page, asFile("dirty-prices.csv"));
  await expect(page.getByText("0 of 7 fixed")).toBeVisible();
  await expect(page.getByText("Reapplied", { exact: false })).toHaveCount(0);
});

test("a recipe follows the bytes, not the file name", async ({ page }) => {
  test.setTimeout(90_000);
  await start(page);
  await page.getByRole("button", { name: "Merge spellings", exact: true }).click();
  await expect(page.getByText("1 of 7 fixed")).toBeVisible();
  await settled(page);

  await page.reload({ waitUntil: "networkidle" });
  await open(page, asFile("renamed-copy.csv"));
  await expect(page.getByText("1 of 7 fixed")).toBeVisible();

  await page.reload({ waitUntil: "networkidle" });
  const changed = Buffer.concat([bytes, Buffer.from("2023-04-20,Cebu,KG,50.00,75\n")]);
  await open(page, asFile("dirty-prices.csv", changed));
  await expect(page.getByText(/^0 of \d+ fixed$/)).toBeVisible();
  await expect(page.getByText("Reapplied", { exact: false })).toHaveCount(0);
});

test("leaving a defect is remembered and does not change the table", async ({ page }) => {
  test.setTimeout(60_000);
  await start(page);
  const row = page.getByRole("listitem").filter({ hasText: "stray spaces" });
  await row.getByRole("button", { name: "Leave as is", exact: true }).click();
  await expect(row.getByText("Left as is")).toBeVisible();
  await expect(page.getByText("0 of 7 fixed")).toBeVisible();
  await settled(page);
  await page.reload({ waitUntil: "networkidle" });
  await open(page, asFile("dirty-prices.csv"));
  await expect(page.getByRole("listitem").filter({ hasText: "stray spaces" }).getByText("Left as is")).toBeVisible();
});

test("the raw table stays out of reach and the fixes survive an engine restart", async ({ page }) => {
  test.setTimeout(120_000);
  await start(page);
  await applyAll(page);
  await page.getByRole("link", { name: "Open SQL Lab" }).click();

  await page.getByLabel("query.sql").fill("SELECT * FROM dirty_prices_raw");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText("Refused before it ran")).toBeVisible();

  await page.getByLabel("query.sql").fill("SELECT count(*) AS n FROM range(100000000000) AS r(i) WHERE i % 97 = 1000");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText("stopped because it took too long", { exact: false })).toBeVisible({ timeout: 60_000 });

  const result = await query(page, "SELECT count(*) AS n, count(DISTINCT unit) AS units FROM dirty_prices");
  await expect(result.getByRole("row").nth(1)).toHaveText(/8\s*1/, { timeout: 30_000 });
});

test("a clean file says so, and the real panel is accessible with hostile names", async ({ page }) => {
  test.setTimeout(60_000);
  await start(page, asFile("tidy.csv", Buffer.from("city,amount\nManila,1\nCebu,2\nDavao,4\n")));
  await expect(page.getByText("The six defect checks found nothing to fix.")).toBeVisible();

  const hostile = '"x""; DROP TABLE y; --",amount\n"east ",1\nwest,2\n';
  await open(page, asFile("hostile.csv", Buffer.from(hostile)));
  await expect(page.getByText("0 of 1 fixed")).toBeVisible();
  await page.getByRole("button", { name: "Trim spaces", exact: true }).click();
  await expect(page.getByText("1 of 1 fixed")).toBeVisible();
  await settled(page);

  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }
});
