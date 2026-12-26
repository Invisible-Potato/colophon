import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, expect, test, type Browser, type Page } from "@playwright/test";

// Measures what a file of a given size costs in a real browser: load time, query times, main-thread
// pauses and peak memory. Not part of `npx playwright test`; run with `npm run perf` (BUILD.md §16).

const FOLDER = path.join(process.cwd(), ".e2e-cache", "perf");
const OUT = path.join(process.cwd(), "e2e", "perf", "results.json");
const DEFAULT_CASES = "parquet:10k,parquet:100k,parquet:1m,parquet:5m,parquet:10m,csv:10k,csv:100k,csv:1m,csv:5m";
const CASES = (process.env.PERF_CASES ?? DEFAULT_CASES).split(",").map((entry) => {
  const [format, size] = entry.trim().split(":");
  return { format, size, file: path.join(FOLDER, `prices-${size}.${format}`) };
});
const LOAD_TIMEOUT_MS = 20 * 60_000;
const REPEATS = 3;

const QUERIES = [
  { name: "count", sql: (t: string) => `SELECT count(*) AS n FROM ${t}` },
  {
    name: "group by commodity",
    sql: (t: string) =>
      `SELECT commodity, count(*) AS n, round(avg(price), 2) AS mean FROM ${t} GROUP BY commodity ORDER BY n DESC`,
  },
  {
    name: "filtered monthly series",
    sql: (t: string) =>
      `SELECT date_trunc('month', date) AS month, round(avg(price), 2) AS mean FROM ${t} WHERE admin1 = 'Region VII' GROUP BY 1 ORDER BY 1`,
  },
  {
    name: "spread by market and commodity",
    sql: (t: string) =>
      `SELECT market, commodity, max(price) - min(price) AS spread FROM ${t} GROUP BY 1, 2 ORDER BY spread DESC LIMIT 20`,
  },
];

type Memory = { peakWorkingSet: number; peakCommit: number } | null;

/** Peak memory of the browser's renderer processes, which hold the page and its DuckDB worker. */
async function rendererPeak(browser: Browser): Promise<Memory> {
  if (process.platform !== "win32") return null;
  const cdp = await browser.newBrowserCDPSession();
  const { processInfo } = (await cdp.send("SystemInfo.getProcessInfo")) as {
    processInfo: { type: string; id: number }[];
  };
  const ids = processInfo.filter((p) => p.type === "renderer").map((p) => p.id);
  if (ids.length === 0) return null;
  const json = execFileSync(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      `@(Get-Process -Id ${ids.join(",")} -ErrorAction SilentlyContinue | Select-Object PeakWorkingSet64,PeakPagedMemorySize64) | ConvertTo-Json -Compress`,
    ],
    { encoding: "utf8" },
  );
  const rows = [JSON.parse(json)].flat() as { PeakWorkingSet64: number; PeakPagedMemorySize64: number }[];
  return {
    peakWorkingSet: Math.max(...rows.map((r) => r.PeakWorkingSet64)),
    peakCommit: Math.max(...rows.map((r) => r.PeakPagedMemorySize64)),
  };
}

async function startWatch(page: Page) {
  await page.evaluate(() => {
    const state = { last: performance.now(), longest: 0, heap: 0 };
    (window as unknown as { watch: typeof state }).watch = state;
    setInterval(() => {
      const now = performance.now();
      state.longest = Math.max(state.longest, now - state.last);
      state.last = now;
      const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      if (memory) state.heap = Math.max(state.heap, memory.usedJSHeapSize);
    }, 25);
  });
}

const readWatch = (page: Page) =>
  page.evaluate(() => {
    const state = (window as unknown as { watch: { longest: number; heap: number } }).watch;
    const result = { longest: Math.round(state.longest), heap: state.heap };
    state.longest = 0;
    return result;
  });

const parseDuration = (text: string) => {
  const match = /([\d.]+) (ms|s)\b/.exec(text);
  if (!match) return null;
  return Math.round(Number(match[1]) * (match[2] === "s" ? 1000 : 1));
};

/** Text of an element that may not be there, without waiting for it to appear. */
async function optionalText(page: Page, locator: ReturnType<Page["locator"]>) {
  return (await locator.count()) > 0 ? ((await locator.first().textContent()) ?? "").trim() : null;
}

function percentile(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

function save(key: string, record: object) {
  const all = existsSync(OUT) ? (JSON.parse(readFileSync(OUT, "utf8")) as Record<string, unknown>) : {};
  all[key] = record;
  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(all, null, 2)}\n`);
}

test.describe.configure({ mode: "serial" });

for (const entry of CASES) {
  test(`${entry.format} ${entry.size}`, async ({ baseURL }) => {
    test.setTimeout(LOAD_TIMEOUT_MS + 10 * 60_000);
    expect(existsSync(entry.file), `${entry.file} — generate it with make-files.py`).toBe(true);
    const fileName = path.basename(entry.file);
    const table = fileName.replace(/\.[^.]+$/, "").replace(/[^a-z0-9]+/g, "_");
    const record: Record<string, unknown> = {
      format: entry.format,
      size: entry.size,
      fileBytes: statSync(entry.file).size,
      browser: "",
      at: new Date().toISOString(),
    };

    // A fresh browser per file, so the peak memory belongs to this file alone.
    const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
    record.browser = `Chromium ${browser.version()}`;
    try {
      const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 720 } });
      // As if the visitor had removed the bundled dataset: nothing loads until a file is chosen.
      await context.addInitScript(() => localStorage.setItem("colophon-sample-dataset", "removed"));
      const page = await context.newPage();
      let crashed = false;
      page.on("crash", () => {
        crashed = true;
      });
      await page.goto("/dataset", { waitUntil: "networkidle" });
      await page.waitForTimeout(1_500);
      await startWatch(page);

      const startedAt = Date.now();
      await page.getByLabel("Choose a data file").setInputFiles(entry.file);
      const ready = page.getByRole("heading", { level: 1, name: fileName, exact: true });
      const failed = page.getByRole("heading", { name: "That file could not be read." });
      await expect(ready.or(failed)).toBeVisible({ timeout: LOAD_TIMEOUT_MS }).catch(() => undefined);
      record.loadWallMs = Date.now() - startedAt;

      if (crashed || !(await ready.isVisible().catch(() => false))) {
        record.outcome = crashed ? "tab crashed" : (await failed.isVisible().catch(() => false)) ? "could not be read" : "did not finish";
        if (!crashed) record.error = await optionalText(page, page.locator("main pre")).catch(() => null);
        record.memory = await rendererPeak(browser).catch(() => null);
        save(`${entry.format}:${entry.size}`, record);
        console.log(JSON.stringify(record));
        return;
      }

      const summary = (await page.locator("main h1 + p").first().textContent()) ?? "";
      record.summary = summary.trim();
      record.loadMs = parseDuration(summary.split("loaded in")[1] ?? "");
      record.rowsShown = /([\d,]+) rows/.exec(summary)?.[1] ?? null;
      record.unchecked = await optionalText(page, page.getByText("Not checked, so defects may remain", { exact: false }));
      const loadWatch = await readWatch(page);
      record.loadLongestGapMs = loadWatch.longest;

      await page.getByRole("link", { name: "Open SQL Lab" }).click();
      await expect(page.getByRole("heading", { name: "Query console" })).toBeVisible();
      const queries: Record<string, unknown>[] = [];
      for (const query of QUERIES) {
        const wall: number[] = [];
        const engine: (number | null)[] = [];
        let outcome = "";
        for (let i = 0; i < REPEATS; i += 1) {
          // Choosing an example clears the previous result, so the next one is this query's.
          await page.getByRole("button", { name: "One with a mistake" }).click();
          await page.getByLabel("query.sql").fill(query.sql(table));
          const live = page.locator("[aria-live=polite]").first();
          await expect(live).toBeEmpty();
          const at = Date.now();
          await page.getByRole("button", { name: "Run", exact: true }).click();
          await expect(live).not.toBeEmpty({ timeout: 60_000 });
          wall.push(Date.now() - at);
          const shown = (await page.locator("section[aria-label='Query editor'] .type-mono-figure").last().textContent()) ?? "";
          engine.push(parseDuration(shown));
          outcome = ((await live.textContent()) ?? "").slice(0, 80);
        }
        queries.push({ name: query.name, wallMs: wall, engineMs: engine, outcome });
      }
      record.queries = queries;
      const allWall = queries.flatMap((q) => q.wallMs as number[]);
      record.queryP50Ms = percentile(allWall, 50);
      record.queryMaxMs = Math.max(...allWall);
      const queryWatch = await readWatch(page);
      record.queryLongestGapMs = queryWatch.longest;
      record.peakJsHeap = queryWatch.heap;
      record.outcome = crashed ? "tab crashed" : "ready";
      record.memory = await rendererPeak(browser).catch(() => null);
      save(`${entry.format}:${entry.size}`, record);
      console.log(JSON.stringify(record));
    } finally {
      await browser.close();
    }
  });
}
