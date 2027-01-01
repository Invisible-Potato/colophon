import { existsSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./test";
import { phone } from "./browsers";
import { PRELOADED, skipPreload as removeSample, waitForBundled } from "./bundled";
import { EMPTY_SCREENS, SCREENS, STANDALONE } from "./routes";

const click = (page: Page, role: "button", name: string) =>
  page.getByRole(role, { name, exact: true }).click();

type View = { name: string; path: string; empty?: boolean; open?: (page: Page) => Promise<void> };

const VIEWS: readonly View[] = [
  ...SCREENS.map((screen) => ({ name: screen.href, path: screen.href })),
  { name: "landing", path: "/" },
  ...STANDALONE.map((screen) => ({ name: screen.href, path: screen.href })),
  { name: "accuracy, attacks open", path: "/accuracy", open: (page) => page.getByText("Every attack, and what stopped it").click() },
  ...EMPTY_SCREENS.map((screen) => ({ name: `${screen.href} empty`, path: screen.href, empty: true })),
  { name: "sql blocked", path: "/sql", open: (page) => click(page, "button", "One the guard blocks") },
  { name: "sql failed", path: "/sql", open: (page) => click(page, "button", "One with a mistake") },
];

async function show(page: Page, view: View) {
  if (view.empty) await removeSample(page);
  await page.goto(view.path);
  if (!view.empty && PRELOADED.has(view.path)) await waitForBundled(page);
  await view.open?.(page);
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme, reducedMotion: "reduce" });

    for (const view of VIEWS) {
      test(`${view.name} passes axe`, async ({ page }) => {
        await show(page, view);
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
      });
    }
  });
}

// 320 px is a desktop page at 400% zoom, which WCAG 1.4.10 asks a page to survive without sideways scrolling.
test.describe("phone, and zoomed in", () => {
  test.use({ ...phone(320), reducedMotion: "reduce" });

  for (const view of VIEWS) {
    test(`${view.name} fits without sideways scrolling`, async ({ page }) => {
      await show(page, view);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });
  }

  test("a pivot shows each row's whole name", async ({ page }) => {
    await page.goto("/pivot");
    await waitForBundled(page);
    const names = page.getByRole("region", { name: "Pivot table" }).locator("tbody th span");
    await expect(names.filter({ hasText: /^Region IV-A$/ })).toBeVisible();
    const cut = await names.evaluateAll((all) => all.filter((name) => name.scrollWidth > name.clientWidth).map((name) => name.textContent));
    expect(cut).toEqual([]);
  });
});

for (const screen of SCREENS) {
  test(`${screen.href} shows its board content`, async ({ page }) => {
    await page.goto(screen.href);
    if (PRELOADED.has(screen.href)) await waitForBundled(page);
    await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeAttached();
    await expect(page.getByRole("main").getByText(screen.content).first()).toBeVisible();
  });
}

for (const screen of EMPTY_SCREENS) {
  test(`${screen.href} shows its empty board`, async ({ page }) => {
    await removeSample(page);
    await page.goto(screen.href);
    await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible();
    await expect(page.getByRole("main").getByText(screen.content).first()).toBeVisible();
    await expect(page.getByText("Nothing loaded yet")).toBeVisible();
  });
}

for (const screen of STANDALONE) {
  test(`${screen.href} shows its board content`, async ({ page }) => {
    await page.goto(screen.href);
    await expect(page).toHaveTitle(`${screen.title} · Colophon`);
    await expect(page.getByText(screen.content).first()).toBeVisible();
  });
}

test("the bundled dataset opens on a first visit, and landing loads none of it", async ({ page }) => {
  const fetched: string[] = [];
  page.on("request", (request) => fetched.push(request.url()));
  await page.goto("/", { waitUntil: "networkidle" });
  expect(fetched.filter((url) => /datasets\/|duckdb|\.wasm/.test(url))).toEqual([]);

  await page.goto("/dashboard");
  await waitForBundled(page);
  await expect(page.getByRole("heading", { level: 1, name: "wfp_food_prices.parquet" })).toBeVisible();
  await expect(page.getByText("Average price", { exact: true })).toBeVisible();
});

for (const gone of ["/reports", "/ocr", "/sources", "/settings", "/signin", "/api/import"]) {
  test(`${gone} is gone, and nothing links to it`, async ({ page }) => {
    expect((await page.goto(gone))?.status()).toBe(404);
    for (const from of ["/", "/dataset", "/dashboard", "/accuracy"]) {
      await page.goto(from);
      await expect(page.locator(`a[href^="${gone}"]`)).toHaveCount(0);
    }
  });
}

test("removing the bundled dataset sticks across a reload, and Load this one brings it back", async ({ page }) => {
  test.setTimeout(90_000); // two full loads
  await page.goto("/dataset");
  await waitForBundled(page);
  await click(page, "button", "Remove this file");
  await expect(page.getByRole("heading", { name: "Start with a dataset." })).toBeVisible();
  const fetched: string[] = [];
  page.on("request", (request) => fetched.push(request.url()));
  await page.goto("/dashboard", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "No data yet." })).toBeVisible();
  await expect(page.getByText("Nothing loaded yet")).toBeVisible();
  expect(fetched.filter((url) => /datasets\//.test(url))).toEqual([]);

  await page.goto("/dataset");
  await expect(page.getByText("247,458 rows · Parquet")).toBeVisible();
  await page.getByRole("button", { name: "Load this one" }).first().click();
  await waitForBundled(page);
  await expect(page.getByRole("heading", { level: 1, name: "wfp_food_prices.parquet" })).toBeVisible();
});

test("a failed download shows the empty boards, not sample figures", async ({ page }) => {
  await page.route("**/datasets/wfp_food_prices.parquet", (route) => route.abort());
  await page.goto("/dataset");
  await expect(page.getByRole("heading", { name: "That file could not be read." })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No data yet." })).toBeVisible();
});

test("Dataset start matches its board", async ({ page }) => {
  await removeSample(page);
  await page.goto("/dataset");
  for (const text of ["YOURS", "OURS", "Or try a public dataset", "Food prices, Philippines"]) {
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(page.getByText("up to 150 MB and 1,000,000 rows")).toBeVisible();
  await expect(page.getByRole("button", { name: "Load this one" })).toHaveCount(1);
});

test("Accuracy shows every attack, or says none is published", async ({ page }) => {
  await page.goto("/accuracy");
  if (!existsSync("public/redteam.json")) {
    await expect(page.getByText("No red-team run is published")).toBeVisible();
    return;
  }
  const redTeam = JSON.parse(readFileSync("public/redteam.json", "utf8")) as { stopped: { n: number; passed: number }; attacks: unknown[] };
  await expect(page.getByText(`${redTeam.stopped.passed}/${redTeam.stopped.n}`, { exact: true })).toBeVisible();
  await page.getByText("Every attack, and what stopped it").click();
  await expect(page.locator("section[aria-labelledby='attacks-heading'] details li")).toHaveCount(redTeam.attacks.length);
});

test("Accuracy renders the published run, or names the missing one", async ({ page }) => {
  await page.goto("/accuracy");
  const heading = page.getByRole("heading", { level: 1 });
  if (!existsSync("public/results.json")) {
    await expect(page.getByText("No run published yet.")).toBeVisible();
    await expect(heading).toHaveText("Not measured yet.");
    await expect(page.getByRole("main")).not.toContainText("%");
    return;
  }
  const results = JSON.parse(readFileSync("public/results.json", "utf8")) as {
    accuracy: { point: number };
    configs: { variable: string; setting: string }[];
    gold: { key: string; pass: boolean }[];
  };
  await expect(heading).toContainText(`${Math.round(results.accuracy.point * 1000) / 10}%`);
  // Every experiment is shown, or the page says none has run.
  if (results.configs.length === 0) await expect(page.getByText("No experiments have run yet.", { exact: false })).toBeVisible();
  else await expect(page.getByRole("region", { name: "Results by configuration" }).locator("tbody tr")).toHaveCount(results.configs.length);
  const failures = results.gold.filter((row) => !row.pass);
  await page.getByRole("button", { name: /^Failures only/ }).click();
  await expect(page.locator("section[aria-labelledby='questions-heading'] li")).toHaveCount(failures.length);
});
