import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PRELOADED, waitForBundled } from "./bundled";
import { SCREENS } from "./routes";

const themeOf = (page: Page) =>
  page.evaluate(() => document.documentElement.getAttribute("data-theme"));

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme, reducedMotion: "reduce" });

    for (const route of SCREENS) {
      test(`${route.href} shows the frame and passes axe`, async ({ page }) => {
        await page.goto(route.href);
        if (PRELOADED.has(route.href)) await waitForBundled(page);
        expect(await themeOf(page)).toBe(colorScheme);
        await expect(page.getByRole("heading", { level: 1, name: route.heading })).toBeAttached();
        await expect(page.locator('a[aria-current="page"]')).toHaveText(route.label);
        await expect(page).toHaveTitle(`${route.label} · Colophon`);

        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
      });
    }
  });
}

test("marks the current step in the analysis flow", async ({ page }) => {
  await page.goto("/dashboard");
  const flow = page.getByRole("list", { name: "Analysis flow" });
  await expect(flow.locator('[aria-current="step"]')).toHaveText("Dashboard");
  await page.goto("/sql");
  await expect(flow.locator('[aria-current="step"]')).toHaveCount(0);
});

test("the theme button switches, and the choice survives a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/analyst");
  await page.getByRole("button", { name: "Switch to Dark theme" }).click();
  expect(await themeOf(page)).toBe("dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(26, 24, 20)");
  await page.reload();
  expect(await themeOf(page)).toBe("dark");
  await page.getByRole("button", { name: "Switch to Light theme" }).click();
  expect(await themeOf(page)).toBe("light");
});

test("follows the system until a theme is chosen", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/analyst");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => themeOf(page)).toBe("dark");
  await page.getByRole("button", { name: "Switch to Light theme" }).click();
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await themeOf(page)).toBe("light");
});

test("sets the theme before the page paints", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.route("**/_next/static/**/*.js", (route) => route.abort());
  await page.goto("/analyst");
  expect(await themeOf(page)).toBe("dark");
});

test("loads the three design fonts", async ({ page }) => {
  await page.goto("/dashboard");
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([
      document.fonts.load('500 28px "Fraunces"'),
      document.fonts.load('400 16px "Archivo"'),
      document.fonts.load('400 13px "IBM Plex Mono"'),
    ]);
    return [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family);
  });
  for (const family of ["Fraunces", "Archivo", "IBM Plex Mono"]) {
    expect(loaded.some((name) => name.replaceAll("_", " ").includes(family))).toBe(true);
  }
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-size", "28px");
  await expect(page.getByRole("region", { name: "Loaded" }).getByText("wfp_food_prices.parquet")).toHaveCSS(
    "font-size",
    "13px",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-family", /Fraunces/);
});

test("uses the design's navigation weights", async ({ page }) => {
  await page.goto("/analyst");
  const link = (name: string) => page.getByRole("link", { name, exact: true });
  await expect(link("Analyst")).toHaveCSS("font-weight", "500");
  await expect(link("Dataset")).toHaveCSS("font-weight", "400");
  await expect(page.getByText("Files you open are read on this device.")).toHaveCSS(
    "font-weight",
    "400",
  );
});

test("shows the focus ring to keyboard users", async ({ page }) => {
  await page.goto("/analyst");
  await page.keyboard.press("Tab");
  const focused = page.locator(":focus");
  await expect(focused).toHaveCSS("outline-style", "solid");
  await expect(focused).toHaveCSS("outline-width", "2px");
});

test("switches off transitions under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/analyst");
  await expect(page.getByRole("link", { name: "How often is this right?" })).toHaveCSS(
    "transition-duration",
    "0s",
  );
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  const menu = (page: Page) => page.getByRole("button", { name: "Menu", exact: true });
  const sections = (page: Page) => page.getByRole("navigation", { name: "Sections" });

  test("shows the page on the first screen, under a short bar with no sideways scroll", async ({ page }) => {
    await page.goto("/analyst");
    await waitForBundled(page);
    const sidebar = await page.locator("aside").boundingBox();
    const content = await page.locator("main").boundingBox();
    expect(sidebar!.y + sidebar!.height).toBeLessThanOrEqual(content!.y);
    // The menu used to fill about 620 pixels before the page's own header.
    expect(content!.y).toBeLessThan(300);
    await expect(sections(page)).toBeHidden();
    // The file and what is sent are said without opening it.
    await expect(page.getByRole("complementary").getByText("wfp_food_prices.parquet").first()).toBeInViewport();
    await expect(page.getByText("The Analyst sends your question and column names")).toBeInViewport();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("the menu opens, moves to another page, and is closed there", async ({ page }) => {
    await page.goto("/analyst");
    await waitForBundled(page);
    await expect(menu(page)).toHaveAttribute("aria-expanded", "false");
    await menu(page).tap();
    await expect(menu(page)).toHaveAttribute("aria-expanded", "true");
    await expect(sections(page).getByRole("link")).toHaveText(["Dataset", "Analyst", "Dashboard", "Pivot Tables", "SQL Lab"]);
    await expect(page.getByRole("region", { name: "Loaded" })).toContainText("247,458 rows");
    // It moves the page down and covers nothing.
    const sidebar = await page.locator("aside").boundingBox();
    expect(sidebar!.y + sidebar!.height).toBeLessThanOrEqual((await page.locator("main").boundingBox())!.y);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);

    await sections(page).getByRole("link", { name: "SQL Lab" }).tap();
    await expect(page.getByRole("heading", { name: "Query console" })).toBeInViewport();
    await expect(sections(page)).toBeHidden();
    // The page already open closes it too.
    await menu(page).tap();
    await sections(page).getByRole("link", { name: "SQL Lab" }).tap();
    await expect(sections(page)).toBeHidden();
  });

  test("the menu works by keyboard, and closing it keeps your place", async ({ page }) => {
    await page.goto("/analyst");
    await waitForBundled(page);
    await menu(page).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(sections(page).getByRole("link", { name: "Dataset" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(sections(page)).toBeHidden();
    await expect(menu(page)).toBeFocused();
    // Closed, its links are out of the way of the Tab key.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "How often is this right?" })).toBeFocused();

    await menu(page).focus();
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/dataset$/);
    await expect(sections(page)).toBeHidden();
    await expect(menu(page)).toBeFocused();
  });

  test("gives touch controls the minimum target", async ({ page }) => {
    await page.goto("/analyst");
    await menu(page).tap();
    for (const control of [
      menu(page),
      page.getByRole("link", { name: "Dataset", exact: true }),
      page.getByRole("link", { name: "Load another dataset" }),
      page.getByRole("button", { name: /Switch to/ }),
    ]) {
      const box = await control.boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
  });
});
