import type { BrowserContext, Page, PlaywrightWorkerOptions } from "@playwright/test";

// Where the three browsers differ in what a test may do, and not in what a visitor gets.

/** A phone's page, for `test.use`. Firefox has no phone mode, so there it is the size and the touch screen only. */
export const phone = (width: number) => ({
  viewport: { width, height: 812 },
  hasTouch: true,
  isMobile: async ({ browserName }: PlaywrightWorkerOptions, provide: (value: boolean) => Promise<void>) => {
    await provide(browserName !== "firefox");
  },
});

export const TAB_SKIPS_LINKS = "Tab passes over links in this browser, as in Safari until Option is held or a setting is changed.";

/** Asks the browser itself, because WebKit's answer depends on the system it was built for. */
export async function tabSkipsLinks(context: BrowserContext) {
  const page = await context.newPage();
  await page.setContent('<a href="#a">A link</a><button>A button</button>');
  await page.keyboard.press("Tab");
  const reached = await page.evaluate(() => document.activeElement?.tagName);
  await page.close();
  return reached !== "A";
}

/** Shows the page in one theme with nothing moving. Motion goes off first: changed together, Firefox starts fading the colours and axe can read one halfway. */
export async function stillIn(page: Page, colorScheme: "light" | "dark") {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.emulateMedia({ colorScheme });
}

const nameOf = (context: BrowserContext) => context.browser()?.browserType().name();

/** Lets a test read back what a page copied. Firefox has no such permission, and needs none to copy. */
export async function allowClipboard(context: BrowserContext) {
  if (nameOf(context) === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  if (nameOf(context) === "webkit") await context.grantPermissions(["clipboard-read"]);
}

export async function copied(page: Page) {
  if (nameOf(page.context()) !== "firefox") return page.evaluate(() => navigator.clipboard.readText());
  // Firefox does not let a test read the clipboard, so paste it.
  await page.evaluate(() => {
    const box = document.createElement("textarea");
    box.id = "pasted";
    document.body.append(box);
    box.focus();
  });
  await page.keyboard.press("ControlOrMeta+v");
  const box = page.locator("#pasted");
  const text = await box.inputValue();
  await box.evaluate((element) => element.remove());
  return text;
}
