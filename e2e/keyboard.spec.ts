import { readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./test";
import { TAB_SKIPS_LINKS, tabSkipsLinks } from "./browsers";
import { PRELOADED, skipPreload, waitForBundled } from "./bundled";
import { SCREENS } from "./routes";

// BUILD.md §16: the whole path without a mouse. Nothing here clicks; every step is Tab, Enter, arrows or typing.
const FIXTURE = { name: "dirty-prices.csv", mimeType: "text/csv", buffer: readFileSync("test/fixtures/dirty-prices.csv") };
const QUESTION = "How many rows does each unit have?";

const isFocused = (target: Locator) => target.evaluate((element) => element === document.activeElement);

/**
 * Presses Tab until the target has focus. Past the last stop a browser goes to its own toolbar, which a test browser has
 * none of: Chromium starts again at the top, but Firefox returns to the part of the page last used, so turn back there.
 */
async function tabTo(page: Page, target: Locator, limit = 150) {
  await expect(target).toBeAttached({ timeout: 30_000 });
  const isFirefox = page.context().browser()?.browserType().name() === "firefox";
  let key = "Tab";
  for (let presses = 0; presses < limit; presses += 1) {
    if (await isFocused(target)) return;
    if (isFirefox && presses > 0 && (await page.evaluate(() => document.activeElement === document.body))) key = key === "Tab" ? "Shift+Tab" : "Tab";
    await page.keyboard.press(key);
  }
  throw new Error(`Tab never reached ${target}`);
}

async function press(page: Page, target: Locator, key = "Enter") {
  await tabTo(page, target);
  await page.keyboard.press(key);
}

async function scriptModel(page: Page) {
  await page.route("**/api/ask", async (route) => {
    const { purpose } = route.request().postDataJSON() as { purpose: string };
    const sent = { model: "scripted-model", tokens: 50, ms: 5, promptVersion: "plan-v3", remaining: 19 };
    await route.fulfill({
      json:
        purpose === "meanings"
          ? { ok: true, meanings: [{ column: "price", meaning: "Retail price of the item" }], ...sent }
          : {
              ok: true,
              reply: {
                understanding: "Count the rows for each unit",
                plan: ["Group by unit", "Count"],
                sql: 'SELECT "unit", count(*) AS n FROM "dirty_prices" GROUP BY 1 ORDER BY 1',
                tables: ["dirty_prices"],
                chart: null,
                unanswerable: null,
                clarify: null,
              },
              ...sent,
            },
    });
  });
}

test("load, fix, confirm a meaning, ask, read the receipts, then edit and run SQL, all from the keyboard", async ({ page, context }) => {
  test.skip(await tabSkipsLinks(context), TAB_SKIPS_LINKS);
  test.setTimeout(120_000);
  await skipPreload(page);
  await scriptModel(page);
  await page.goto("/dataset", { waitUntil: "networkidle" });

  // Load a file.
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), press(page, page.getByRole("button", { name: "Choose file", exact: true }))]);
  await chooser.setFiles(FIXTURE);
  await expect(page.getByRole("heading", { name: FIXTURE.name, exact: true })).toBeVisible({ timeout: 45_000 });

  // Fix a defect and confirm a meaning.
  await press(page, page.getByRole("button", { name: "Merge spellings", exact: true }));
  await expect(page.getByText("1 of 7 fixed")).toBeVisible();
  await expect(page.getByText("Updating the cleaned table…")).toHaveCount(0);
  await press(page, page.getByRole("button", { name: "Suggest meanings", exact: true }));
  await press(page, page.getByRole("button", { name: "Confirm price", exact: true }));
  await expect(page.getByText("1 of 5 confirmed")).toBeVisible();

  // Ask.
  await press(page, page.getByRole("link", { name: "Analyst", exact: true }));
  await tabTo(page, page.getByLabel("Ask the data a question."));
  await page.keyboard.type(QUESTION);
  await page.keyboard.press("Enter");
  const card = page.getByRole("article", { name: QUESTION });
  await expect(card.getByRole("tab", { name: "Answer" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("status").filter({ hasText: "Answered. Highest n: " })).toBeAttached();

  // Tab reaches the tab list once, and arrows move inside it.
  await tabTo(page, card.getByRole("tab", { name: "Answer" }));
  for (const [key, name] of [["ArrowRight", "SQL"], ["ArrowRight", /^Rows/], ["End", /^Checks/], ["ArrowRight", "Answer"], ["ArrowLeft", /^Checks/], ["Home", "Answer"]] as const) {
    await page.keyboard.press(key);
    const tab = card.getByRole("tab", { name, exact: typeof name === "string" });
    await expect(tab).toBeFocused();
    await expect(tab).toHaveAttribute("aria-selected", "true");
  }

  // A figure opens its row, and focus goes there.
  await press(page, card.getByRole("button", { name: /show the row behind this figure$/ }).first());
  await expect(card.getByRole("tabpanel")).toBeFocused();
  await expect(card.locator('tr[aria-current="true"]')).toHaveCount(1);

  // Edit SQL and run it, twice.
  await press(page, page.getByRole("link", { name: "SQL Lab", exact: true }));
  const editor = page.getByLabel("query.sql");
  for (const [sql, figure] of [["SELECT count(*) AS n FROM dirty_prices", "9"], ["SELECT count(*) + 1 AS n FROM dirty_prices", "10"]]) {
    await tabTo(page, editor);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(sql);
    await page.keyboard.press("ControlOrMeta+Enter");
    await expect(page.getByRole("table", { name: "Query result rows" })).toContainText(figure);
  }
  // Tab leaves the editor rather than typing into it.
  await page.keyboard.press("Tab");
  await expect(editor).not.toBeFocused();
});

for (const path of ["/", "/accuracy", ...SCREENS.map(({ href }) => href)]) {
  test(`${path}: the first Tab offers a way past the navigation, and every stop shows where you are`, async ({ page, context }) => {
    test.skip(await tabSkipsLinks(context), TAB_SKIPS_LINKS);
    test.setTimeout(90_000);
    await page.goto(path, { waitUntil: "networkidle" });
    if (PRELOADED.has(path)) await waitForBundled(page);
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to the page" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main")).toBeFocused();

    // From there, each stop must be on the page, drawn, and marked by a ring of its own or of its label.
    for (let stop = 0; stop < 25; stop += 1) {
      await page.keyboard.press("Tab");
      const problem = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null;
        if (!element || element === document.body) return null;
        const ringed = (node: Element | null) => Boolean(node && getComputedStyle(node).outlineStyle !== "none" && parseFloat(getComputedStyle(node).outlineWidth) >= 2);
        const label = element instanceof HTMLInputElement ? (element.labels?.[0] ?? element.closest("label") ?? element.parentElement) : null;
        const name = `${element.tagName} ${element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 40)}`;
        if (!ringed(element) && !ringed(label) && !ringed(element.nextElementSibling)) return `${name} shows no focus ring`;
        const box = (label ?? element).getBoundingClientRect();
        return box.width > 1 && box.height > 1 && box.bottom > 0 && box.top < window.innerHeight ? null : `${name} has focus out of sight`;
      });
      expect(problem).toBeNull();
    }
  });
}

// The sidebar is as tall as the page, so its last line drops when results arrive. The browser used to follow that line
// and throw the window to the bottom, away from the control in use. Holding the engine back makes it happen every time.
for (const { path, name } of [
  { path: "/pivot", name: "Columns: group dates by" },
  { path: "/dashboard", name: "See the dataset" },
]) {
  test(`${path}: results that arrive late do not move the page away from the control in use`, async ({ page, context }) => {
    test.skip(name === "See the dataset" && (await tabSkipsLinks(context)), TAB_SKIPS_LINKS);
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (this: Worker, ...message: unknown[]) {
        const late = document.body?.innerText.includes("Computing…");
        setTimeout(() => Reflect.apply(send, this, message), late ? 200 : 0);
      } as typeof send;
    });
    await page.goto(path);
    const pending = page.getByText("Computing…");
    await expect(pending.first()).toBeVisible({ timeout: 45_000 });
    const control = page.getByRole("main").getByLabel(name).or(page.getByRole("main").getByRole("link", { name })).first();
    await tabTo(page, control);
    expect(await pending.count()).toBeGreaterThan(0);
    await expect(pending).toHaveCount(0, { timeout: 45_000 });
    await expect(page.getByRole("main").locator("table, svg[role='img']").first()).toBeVisible();
    await expect(control).toBeFocused();
    await expect(control).toBeInViewport();
  });
}
