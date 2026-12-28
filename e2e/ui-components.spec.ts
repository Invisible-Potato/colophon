import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const LIGHT = {
  accent: "rgb(160, 78, 51)",
  onAccent: "rgb(255, 255, 255)",
  sunk: "rgb(223, 219, 201)",
  wash: "rgb(240, 221, 212)",
};

for (const colorScheme of ["light", "dark"] as const) {
  test(`has no accessibility violations in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/ui-review");
    // Interactive states have their own colours, so check those too.
    await page.getByRole("button", { name: "Total volume" }).click();
    await page.getByRole("button", { name: "Average" }).click();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  });
}

test.describe("light theme details", () => {
  test.use({ colorScheme: "light" });

  test("primary button uses the accent and lifts on hover", async ({ page }) => {
    await page.goto("/ui-review");
    const button = page.getByRole("button", { name: "Run query" });
    await expect(button).toHaveCSS("background-color", LIGHT.accent);
    await expect(button).toHaveCSS("color", LIGHT.onAccent);
    await expect(button).toHaveCSS("border-radius", "4px");
    await button.hover();
    await expect(button).toHaveCSS("translate", /-1px|0px -1px/);
    await button.click();
    await expect(page.getByRole("status")).toHaveText("Primary pressed 1 times");
  });

  test("hover does not lift under reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/ui-review");
    const button = page.getByRole("button", { name: "Run query" });
    await button.hover();
    await expect(button).toHaveCSS("translate", "none");
    await expect(button).toHaveCSS("transition-duration", "0s");
  });

  test("button links look like buttons and navigate", async ({ page }) => {
    await page.goto("/ui-review");
    const link = page.getByRole("link", { name: "Go to Dataset" });
    await expect(link).toHaveCSS("background-color", LIGHT.accent);
    await expect(link).toHaveCSS("color", LIGHT.onAccent);
    await link.click();
    await expect(page).toHaveURL(/\/dataset$/);
  });

  test("a disabled button explains itself and does nothing", async ({ page }) => {
    await page.goto("/ui-review");
    const button = page.getByRole("button", { name: "Run without data" });
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await expect(button).toHaveAccessibleDescription("Load a dataset before running a query.");
    await expect(page.getByText("Load a dataset before running a query.")).toBeVisible();
    await button.click({ force: true });
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status")).toHaveText("Primary pressed 0 times");
  });

  test("a toggling chip reports its state; a plain chip does not", async ({ page }) => {
    await page.goto("/ui-review");
    const toggle = page.getByRole("button", { name: "Total volume" });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(toggle).toHaveCSS("border-radius", "999px");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(toggle).toHaveCSS("background-color", LIGHT.accent);
    await expect(page.getByRole("button", { name: /most gaps/ })).not.toHaveAttribute(
      "aria-pressed",
      /.*/,
    );
  });

  test("status pills pair a glyph with a word", async ({ page }) => {
    await page.goto("/ui-review");
    for (const [glyph, word] of [
      ["✓", "Passed"],
      ["⚠", "2 groups have few rows"],
      ["↻", "Repaired"],
      ["✕", "Failed"],
    ]) {
      await expect(page.getByText(`${glyph}${word}`, { exact: true })).toBeVisible();
    }
  });

  test("segmented control works from the keyboard", async ({ page }) => {
    await page.goto("/ui-review");
    const group = page.getByRole("group", { name: "How values are combined" });
    const sum = group.getByRole("button", { name: "Sum" });
    const average = group.getByRole("button", { name: "Average" });
    await expect(sum).toHaveAttribute("aria-pressed", "true");
    const widths = await group.evaluate((el) => {
      const buttons = [...el.querySelectorAll("button")];
      const content = buttons.reduce((total, b) => total + b.getBoundingClientRect().width, 0);
      return { group: el.getBoundingClientRect().width, content };
    });
    expect(widths.group).toBeLessThanOrEqual(widths.content + 2);
    await sum.focus();
    await page.keyboard.press("Tab");
    await expect(average).toBeFocused();
    await expect(average).toHaveCSS("outline-width", "2px");
    await expect(group).toHaveCSS("overflow", "visible");
    await page.keyboard.press("Enter");
    await expect(average).toHaveAttribute("aria-pressed", "true");
    await expect(sum).toHaveAttribute("aria-pressed", "false");
    await expect(average).toHaveCSS("background-color", LIGHT.accent);
    await expect(page.getByText("Selected: average")).toBeVisible();
  });

  test("table follows the evidence styles", async ({ page }) => {
    await page.goto("/ui-review");
    const table = page.getByRole("table", { name: "Sample columns" });
    await expect(table.getByRole("row").first()).toHaveCSS("background-color", LIGHT.sunk);
    await expect(table.getByRole("rowheader", { name: "sample_a" })).toHaveCSS("font-size", "13px");
    const figure = table.getByRole("cell", { name: "101.2%" });
    await expect(figure).toHaveCSS("text-align", "right");
    await expect(figure).toHaveCSS("font-variant-numeric", "tabular-nums");
    await expect(table.locator('tr[aria-current="true"]')).toHaveCSS("background-color", LIGHT.wash);
    await expect(page.getByRole("table", { name: "Empty sample" })).toContainText(
      "No rows match this filter.",
    );
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("wide tables scroll inside their box, reachable by keyboard", async ({ page }) => {
    await page.goto("/ui-review");
    const region = page.getByRole("region", { name: "Sample columns" });
    await expect(region).toHaveAttribute("tabindex", "0");
    const sizes = await region.evaluate((el) => [el.scrollWidth, el.clientWidth]);
    expect(sizes[0]).toBeGreaterThan(sizes[1]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("controls meet the touch target", async ({ page }) => {
    await page.goto("/ui-review");
    for (const control of [
      page.getByRole("button", { name: "Add page" }),
      page.getByRole("link", { name: "Go to Dataset" }),
      page.getByRole("button", { name: "Total volume" }),
      page.getByRole("button", { name: "Average" }),
    ]) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });
});
