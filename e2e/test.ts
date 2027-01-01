import { test as base, type BrowserContext } from "@playwright/test";

export { expect } from "@playwright/test";

/**
 * Firefox crashes when a page and a test tool both read `ariaLabelledByElements`, which axe and Playwright do and
 * Colophon does not. Hiding it from the page leaves axe to read the attribute instead. A later Firefox build from
 * Playwright has the fix (microsoft/playwright#43967), so drop this file on upgrade.
 */
export async function avoidFirefoxCrash(context: BrowserContext) {
  if (context.browser()?.browserType().name() !== "firefox") return;
  await context.addInitScript(() => {
    delete (Element.prototype as Partial<Element>).ariaLabelledByElements;
  });
}

/** Every page a test is given. A test that opens a context of its own calls `avoidFirefoxCrash` itself. */
export const test = base.extend({
  context: async ({ context }, provide) => {
    await avoidFirefoxCrash(context);
    await provide(context);
  },
});
