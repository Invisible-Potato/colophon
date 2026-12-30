import { DUCKDB_ENGINE_VERSION, ENGINE_FILE_PATH, EXTENSION_REPOSITORY_PATH } from "./duck/config";

/**
 * For `headers()` in next.config.ts. A new engine gets a new address, so a browser can keep these for a year and
 * never ask whether they changed.
 *
 * - The version is part of each rule, so "not found" for another version is never kept.
 * - The worker scripts are left out. A worker obeys the policy its script was served with (security-headers.ts), so
 *   a script kept for a year would keep an old policy for a year.
 */
export function cacheHeaders() {
  const headers = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];
  return [
    { source: `${ENGINE_FILE_PATH}/:file([^/]+\\.wasm)`, headers },
    { source: `${EXTENSION_REPOSITORY_PATH}/${DUCKDB_ENGINE_VERSION}/:platform/:file([^/]+\\.wasm)`, headers },
  ];
}
