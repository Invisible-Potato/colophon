import { expect, type Page } from "@playwright/test";

/** The workspace pages that open the bundled dataset and show its real figures. */
export const PRELOADED = new Set(["/dataset", "/analyst", "/dashboard", "/pivot", "/sql"]);

/** The visitor removed the bundled dataset earlier: the empty boards, and the engine waits for a file. */
export const skipPreload = (page: Page) =>
  page.addInitScript(() => localStorage.setItem("colophon-sample-dataset", "removed"));

/** Waits until the bundled food price data is open, as the sidebar reports it. A narrow window keeps that in its menu. */
export const waitForBundled = (page: Page) =>
  expect(page.locator("aside").first()).toContainText("247,458 rows", { timeout: 60_000 });
