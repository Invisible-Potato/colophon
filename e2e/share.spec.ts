import { readFileSync } from "node:fs";
import { deflateSync, inflateSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { avoidFirefoxCrash, expect, test } from "./test";
import { allowClipboard, copied, stillIn } from "./browsers";
import { skipPreload, waitForBundled } from "./bundled";

// Share links and the Markdown export, in a real browser. The model is scripted for the one question that
// makes the link; opening a link must never reach it, so every other request to it fails the test.
const FIXTURE = { name: "dirty-prices.csv", mimeType: "text/csv", buffer: readFileSync("test/fixtures/dirty-prices.csv") };
const SQL = 'SELECT "unit", count(*) AS n FROM "dirty_prices" GROUP BY 1 ORDER BY 1';
const QUESTION = "How many rows does each unit have?";
const PREFIX = "#share=";

type Link = Record<string, unknown>;
const unpack = (url: string) => JSON.parse(inflateSync(Buffer.from(url.split(PREFIX)[1], "base64url")).toString("utf8")) as Link;
const pack = (link: Link | string) => `/analyst${PREFIX}${deflateSync(typeof link === "string" ? link : JSON.stringify(link)).toString("base64url")}`;

async function openFixture(page: Page) {
  await page.goto("/dataset", { waitUntil: "networkidle" });
  await page.getByLabel("Choose a data file").first().setInputFiles(FIXTURE);
  await expect(page.getByRole("heading", { name: FIXTURE.name, exact: true })).toBeVisible({ timeout: 45_000 });
}

/** Opens the fixture from the Dataset page without reloading, as a reader sent there by a link would. */
async function openFixtureFromLink(page: Page) {
  await page.getByRole("main").getByRole("link", { name: "Go to Dataset" }).first().click();
  await page.getByLabel("Choose a data file").first().setInputFiles(FIXTURE);
  await expect(page.getByRole("heading", { name: FIXTURE.name, exact: true })).toBeVisible({ timeout: 45_000 });
  await page.getByRole("link", { name: "Analyst", exact: true }).click();
}

function countModelCalls(page: Page) {
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/")) calls.push(request.url());
  });
  return calls;
}

async function expectNoAxeViolations(page: Page) {
  for (const colorScheme of ["dark", "light"] as const) {
    await stillIn(page, colorScheme);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }
}

test("an answer becomes a link, and a stranger with the same file computes it again", async ({ page, context, browser }) => {
  test.setTimeout(120_000);
  await allowClipboard(context);
  await skipPreload(page);
  await openFixture(page);
  await page.getByRole("button", { name: "Merge spellings", exact: true }).click();
  await expect(page.getByText("1 of 7 fixed")).toBeVisible();
  await expect(page.getByText("Updating the cleaned table…")).toHaveCount(0);
  await page.route("**/api/ask", (route) =>
    route.fulfill({
      json: {
        ok: true,
        reply: {
          understanding: "Count the rows for each unit",
          plan: ["Group the rows by unit", "Count each group"],
          sql: SQL,
          tables: ["dirty_prices"],
          chart: { mark: "bar", x: "unit", y: "n", rationale: "compare" },
          unanswerable: null,
          clarify: null,
        },
        model: "scripted-model",
        tokens: 120,
        ms: 5,
        promptVersion: "plan-v3",
        remaining: 24,
      },
    }),
  );
  await page.getByRole("link", { name: "Analyst", exact: true }).click();
  await page.getByLabel("Ask the data a question.").fill(QUESTION);
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  const card = page.getByRole("article", { name: QUESTION });
  await expect(card.getByText("Highest n: ", { exact: false })).toBeVisible({ timeout: 30_000 });
  const answer = await card.locator("p").filter({ hasText: "Highest n: " }).textContent();

  await card.getByRole("button", { name: "Copy link" }).click();
  await expect(card.getByRole("status")).toContainText("Link copied. It holds the question");
  const url = await copied(page);
  const link = unpack(url);
  expect(link).toMatchObject({ v: 1, question: QUESTION, sql: SQL, fixes: ["case-variants:unit"], bundled: false });
  for (const value of ["Manila", "Cebu", "1,204.50", "15/04/2023", "TOTAL", String(answer)]) expect(JSON.stringify(link)).not.toContain(value);

  // The saved file holds the answer and its receipts.
  const [download] = await Promise.all([page.waitForEvent("download"), card.getByRole("button", { name: "Save as Markdown" }).click()]);
  expect(download.suggestedFilename()).toBe("how-many-rows-does-each-unit-have.md");
  const saved = readFileSync(await download.path(), "utf8");
  for (const part of [`# ${QUESTION}`, String(answer).slice(0, 12), SQL, "## Checks", "## Sent to the model", '"rows_included"']) expect(saved).toContain(part);

  // Someone else, in a browser that has never seen this file or its fixes.
  const stranger = await browser.newContext();
  await avoidFirefoxCrash(stranger);
  const theirs = await stranger.newPage();
  await skipPreload(theirs);
  const calls = countModelCalls(theirs);
  await theirs.goto(url);
  await expect(theirs.getByRole("heading", { name: "An answer from a link." })).toBeVisible();
  await expect(theirs.getByText("a link never carries a file", { exact: false })).toBeVisible();
  await expectNoAxeViolations(theirs);
  await openFixtureFromLink(theirs);

  // Their file has none of the fixes, so the link asks before it changes anything.
  await expect(theirs.getByText("Merge spellings (unit)", { exact: false })).toBeVisible();
  await expect(theirs.getByRole("article")).toHaveCount(0);
  await theirs.getByRole("button", { name: "Use the link's fixes" }).click();
  const again = theirs.getByRole("article", { name: QUESTION });
  await expect(again.getByText("with the same result the link was made with", { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(again.locator("p").filter({ hasText: "Highest n: " })).toHaveText(String(answer));
  await again.getByRole("tab", { name: /^Sent/ }).click();
  await expect(again.getByRole("tabpanel")).toContainText("Nothing was sent. This answer came from a link");
  await expectNoAxeViolations(theirs);

  await theirs.getByRole("button", { name: "Close it" }).click();
  await expect(again).toHaveCount(0);
  expect(new URL(theirs.url()).hash).toBe("");
  expect(calls).toEqual([]);
  await stranger.close();
});

test("a link to the public dataset opens by itself, and a changed result is flagged", async ({ page }) => {
  test.setTimeout(90_000);
  const calls = countModelCalls(page);
  // The real fingerprint of the bundled file, taken the way the app takes it.
  const { createHash } = await import("node:crypto");
  const hash = createHash("sha256").update(readFileSync("public/datasets/wfp_food_prices.parquet")).digest("hex").slice(0, 16);
  const link = {
    v: 1,
    question: "How many price records are there?",
    plan: ["Count the rows"],
    sql: 'SELECT count(*) AS records FROM "wfp_food_prices"',
    chart: null,
    data: [{ file: "wfp_food_prices.parquet", table: "wfp_food_prices", hash }],
    bundled: true,
    fixes: [],
    resultHash: "0".repeat(64),
    at: "2026-12-26T00:00:00.000Z",
  };
  await page.goto(pack(link));
  await waitForBundled(page);
  const card = page.getByRole("article", { name: link.question });
  await expect(card.getByText("247,458").first()).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText("the result is not the one the link was made with", { exact: false })).toBeVisible();
  await card.getByRole("tab", { name: /^Checks/ }).click();
  await expect(card.getByRole("tabpanel")).toContainText("Result is non-empty");
  await expectNoAxeViolations(page);
  expect(calls).toEqual([]);

  // A hostile link pasted into the same tab: well formed, but its SQL is not a SELECT.
  await page.goto(pack({ ...link, question: "Drop it <img src=x onerror=window.pwned=1>", sql: 'DROP TABLE "wfp_food_prices"' }));
  await expect(page.getByText("Refused by the guard", { exact: false }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Copy link" })).toHaveCount(0);

  // Column names and a chart written by an attacker are text, wherever they are drawn.
  const name = `"]+(window.pwned=1)+["<img src=x onerror=window.pwned=1>`;
  const quoted = `"${name.replaceAll('"', '""')}"`;
  await page.goto(
    pack({
      ...link,
      question: "Chart it",
      sql: `SELECT "date" AS ${quoted}, avg("price") AS "datum['x']" FROM "wfp_food_prices" GROUP BY 1 ORDER BY 1`,
      chart: { mark: "line", x: name, y: "datum['x']" },
    }),
  );
  const chart = page.getByRole("article", { name: "Chart it" });
  await expect(chart.getByRole("tab", { name: /^Rows/ })).toBeVisible({ timeout: 30_000 });
  await chart.getByRole("tab", { name: /^Rows/ }).click();
  await expect(chart.getByRole("columnheader").first()).toContainText("<img src=x");
  await page.waitForTimeout(1_000);
  expect(await page.evaluate(() => (window as unknown as { pwned?: number }).pwned)).toBeUndefined();
  expect(calls).toEqual([]);
});

test("a damaged or hostile link runs nothing and leaves the page usable", async ({ page }) => {
  test.setTimeout(60_000);
  await skipPreload(page);
  const calls = countModelCalls(page);
  for (const address of [`/analyst${PREFIX}not-a-link`, pack(" ".repeat(5_000_000)), pack({ v: 1, sql: "SELECT 1" })]) {
    await page.goto("about:blank");
    await page.goto(address);
    await expect(page.getByText("This link can't be opened.", { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Nothing to ask yet." })).toBeVisible();
  }
  await expectNoAxeViolations(page);
  await page.getByRole("button", { name: "Close it" }).click();
  await expect(page.getByText("This link can't be opened.", { exact: false })).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("a link needs exactly the same file, and never swaps yours without asking", async ({ page }) => {
  test.setTimeout(60_000);
  await skipPreload(page);
  await openFixture(page);
  await page.getByRole("link", { name: "Analyst", exact: true }).click();
  await expect(page.getByLabel("Ask the data a question.")).toBeVisible();
  const link = { v: 1, question: "Q", plan: [], sql: "SELECT 1 AS n", chart: null, bundled: true, fixes: [], resultHash: "0".repeat(64), at: "2026-12-26T00:00:00.000Z" };
  const address = pack({ ...link, data: [{ file: "wfp_food_prices.parquet", table: "wfp_food_prices", hash: "a".repeat(16) }] });
  await page.evaluate((hash) => (window.location.hash = hash), address.slice(address.indexOf("#")));
  await expect(page.getByText("Opening it closes dirty-prices.csv.", { exact: false })).toBeVisible();
  await expect(page.getByRole("region", { name: "Loaded" }).getByText("dirty-prices.csv")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(0);
});
