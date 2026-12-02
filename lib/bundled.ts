import { getDataSession, loadBundled } from "./duck/session";
import { isSampleLoaded } from "./sample-state";

/**
 * The public dataset the workspace opens with (CLAUDE.md §10, decision 3): WFP's Philippines food prices,
 * bundled in public/datasets with its licence. Landing never loads it; only workspace pages do.
 */
export const BUNDLED_DATASET = {
  url: "/datasets/wfp_food_prices.parquet",
  fileName: "wfp_food_prices.parquet",
  title: "Food prices, Philippines",
  meta: "247,458 rows · Parquet",
} as const;

/** Loads the bundled dataset unless the visitor removed it or something is already loaded. */
export function preloadBundled() {
  if (!isSampleLoaded() || getDataSession().status !== "idle") return;
  void loadBundled(BUNDLED_DATASET.url, BUNDLED_DATASET.fileName);
}

/** "Load this one": loads it again, even after a failed attempt. */
export function reloadBundled() {
  if (getDataSession().status === "loading") return;
  void loadBundled(BUNDLED_DATASET.url, BUNDLED_DATASET.fileName);
}
