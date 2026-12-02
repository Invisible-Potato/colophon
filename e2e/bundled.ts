import { expect, type Page } from "@playwright/test";

/** The workspace pages that open the bundled dataset and show its real figures. */
export const PRELOADED = new Set(["/dataset", "/analyst", "/dashboard", "/pivot", "/sql"]);

/** The visitor removed the bundled dataset earlier: the empty boards, and the engine waits for a file. */
export const skipPreload = (page: Page) =>
  page.addInitScript(() => localStorage.setItem("colophon-sample-dataset", "removed"));

/** Waits until the bundled food price data is open, as the sidebar reports it. */
export const waitForBundled = (page: Page) =>
  expect(page.getByRole("complementary").getByText("247,458 rows", { exact: false })).toBeVisible({ timeout: 60_000 });
