import { rm } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { expect, test } from "./test";
import { BROWSER_EXTENSIONS, DUCKDB_ENGINE_VERSION, ENGINE_FILE_PATH } from "../lib/duck/config";
import { waitForBundled } from "./bundled";

// What a browser may keep without asking again (lib/cache-headers.ts), on a production build.
const KEPT = "public, max-age=31536000, immutable";
const EXTENSIONS = `/duckdb-ext/${DUCKDB_ENGINE_VERSION}`;

test("only the engine files with a version in their address are kept", async ({ request }) => {
  const caching = async (path: string) => {
    const response = await request.head(path);
    return `${response.status()} ${response.headers()["cache-control"]}`;
  };
  for (const platform of ["eh", "mvp"]) {
    expect(await caching(`${ENGINE_FILE_PATH}/duckdb-${platform}.wasm`)).toBe(`200 ${KEPT}`);
    for (const extension of BROWSER_EXTENSIONS) {
      expect(await caching(`${EXTENSIONS}/wasm_${platform}/${extension}.duckdb_extension.wasm`)).toBe(`200 ${KEPT}`);
    }
    // The worker carries the engine's security policy, so a change to it has to arrive.
    expect(await caching(`${ENGINE_FILE_PATH}/duckdb-browser-${platform}.worker.js`)).toBe("200 public, max-age=0");
  }
  for (const path of ["/results.json", "/datasets/wfp_food_prices.parquet"]) {
    expect(await caching(path)).toBe("200 public, max-age=0");
  }
  // A page left open across an update must not remember "not found".
  for (const path of ["/duckdb/0.0.1/duckdb-eh.wasm", "/duckdb-ext/v0.0.1/wasm_eh/json.duckdb_extension.wasm"]) {
    expect(await caching(path)).toMatch(/^404 (?!.*immutable)/);
  }
});

test("a second visit asks for none of them again", async ({ baseURL }, testInfo) => {
  test.setTimeout(120_000);
  // The usual test browser keeps its cache in memory, which is too small for the engine. This one has a disk.
  const profile = testInfo.outputPath("profile");
  const context = await chromium.launchPersistentContext(profile, { baseURL });
  try {
    const sent: number[] = [];
    for (let visit = 1; visit <= 2; visit += 1) {
      const page = await context.newPage();
      const [worker] = await Promise.all([page.waitForEvent("worker"), page.goto("/sql")]);
      await waitForBundled(page);
      const files = await worker.evaluate(() =>
        (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
          .filter(({ name }) => name.endsWith(".wasm"))
          .map(({ transferSize }) => transferSize),
      );
      expect(files).toHaveLength(1 + BROWSER_EXTENSIONS.length);
      sent.push(files.reduce((total, bytes) => total + bytes, 0));
      await page.close();
    }
    expect(sent[0]).toBeGreaterThan(5_000_000);
    expect(sent[1]).toBe(0);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
