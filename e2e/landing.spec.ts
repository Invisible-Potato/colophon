import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const colorScheme of ["light", "dark"] as const) {
  test(`passes axe in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.goto("/");
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  });
}

test("makes its argument with the board's content", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Colophon");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ask your data.");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Get the receipts.");
  await expect(page.getByText("Three public datasets loaded")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What is in the workspace." })).toBeVisible();
  await expect(page.getByRole("list", { name: "Agent steps" }).getByRole("listitem")).toHaveCount(7);
});

test("labels the demo and keeps the failure beside its repair", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Example run · sample figures")).toBeVisible();
  const steps = page.getByRole("list", { name: "Agent steps" });
  await expect(steps.getByText('Binder Error: no column named "region"')).toBeVisible();
  await expect(steps.getByText(/failed SQL sent back/)).toBeVisible();
});

test("states the approved privacy claims", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(footer).toContainText("Files you open are read on this device.");
  await expect(footer).toContainText("A database import passes through our server, and that page says so.");
  await expect(footer).toContainText("Your question and the column names are sent when you ask");
});

test("every link on the page leads somewhere", async ({ page, request }) => {
  await page.goto("/");
  const hrefs = await page.locator("a[href^='/']").evaluateAll((links) => [
    ...new Set(links.map((link) => link.getAttribute("href")!)),
  ]);
  expect(hrefs.length).toBeGreaterThan(8);
  for (const href of hrefs) {
    expect((await request.get(href)).status(), href).toBe(200);
  }
  await page.getByRole("link", { name: "How it works" }).click();
  await expect(page).toHaveURL(/#how$/);
  await page.getByRole("banner").getByRole("link", { name: "Open the workspace" }).click();
  await expect(page).toHaveURL(/\/analyst$/);
});

test("plays on load and replays on request", async ({ page }) => {
  await page.goto("/");
  const run = page.getByTestId("demo-run");
  await expect(run.locator(".reveal").first()).toHaveCSS("animation-name", "reveal");
  await run.evaluate((element) => element.setAttribute("data-first-run", "yes"));
  await page.getByRole("button", { name: "Run it again" }).click();
  await expect(run).not.toHaveAttribute("data-first-run", "yes");
  await expect(run.locator(".grow-bar").first()).toHaveCSS("animation-name", "grow-bar");
});

test("shows everything at once under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const animated = page.locator(".reveal, .grow-bar");
  expect(await animated.count()).toBeGreaterThan(10);
  const stillMoving = await animated.evaluateAll(
    (items) => items.filter((item) => getComputedStyle(item).animationName !== "none").length,
  );
  expect(stillMoving).toBe(0);
  await expect(page.getByText("Nueva Ecija, up")).toHaveCSS("opacity", "1");
});

test("bars use the chart colour, never the accent", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(".grow-bar").first()).toHaveCSS("background-color", "rgb(31, 107, 107)");
});

test("the hero uses the design's display size on desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-size", "68px");
});

test("workspace cards keep a visible keyboard ring", async ({ page }) => {
  await page.goto("/");
  const card = page.getByRole("link", { name: /^Dataset/ });
  await card.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(card).toHaveCSS("outline-width", "2px");
  await expect(card).toHaveCSS("outline-offset", "-2px");
});

test("does not load the query engine", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto("/", { waitUntil: "networkidle" });
  expect(requests.filter((url) => /duckdb|\.wasm|tesseract/i.test(url))).toEqual([]);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("fits without sideways scrolling", async ({ page }) => {
    await page.goto("/");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-size", "28px");
  });

  test("header links meet the touch target", async ({ page }) => {
    await page.goto("/");
    for (const name of ["How it works", "Sign in", "Open the workspace"]) {
      const box = await page.getByRole("link", { name, exact: true }).boundingBox();
      expect(box!.height, name).toBeGreaterThanOrEqual(44);
    }
  });
});
