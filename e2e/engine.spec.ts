import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { skipPreload } from "./bundled";
import { MILLION_ROW_PARQUET } from "./global-setup";

const axeViolations = async (page: Page) => {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`);
};

const chooseFile = (page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) =>
  page.getByLabel("Choose a data file").setInputFiles(file);

const csv = (name: string, text: string) => ({ name, mimeType: "text/csv", buffer: Buffer.from(text) });

async function runQuery(page: Page, sql: string) {
  await page.getByLabel("query.sql").fill(sql);
  await page.getByRole("button", { name: "Run", exact: true }).click();
}

test.describe.serial("one million rows in a real browser", () => {
  test.setTimeout(120_000);

  let page: Page;
  const requests: string[] = [];

  test.beforeAll(async ({ browser }) => {
    page = await browser.newPage();
    // The visitor removed the bundled dataset, so nothing is loaded until they choose a file.
    await skipPreload(page);
    page.on("request", (request) => requests.push(request.url()));
    await page.goto("/dataset", { waitUntil: "networkidle" });
    // A person needs longer than this to pick a file. A file chosen in the first
    // second after page load can pause the tab once: see BUILD.md §8, known limits.
    await page.waitForTimeout(1_500);
  });

  test.afterAll(async () => {
    await page.close();
  });

  test("with the bundled dataset removed, does not start the engine until a file is chosen", async () => {
    expect(requests.filter((url) => /duckdb|\.wasm/.test(url))).toEqual([]);
  });

  test("loads and profiles the file without freezing the tab", async () => {
    await page.evaluate(() => {
      const state = { last: performance.now(), longest: 0 };
      (window as unknown as { heartbeat: typeof state }).heartbeat = state;
      setInterval(() => {
        const now = performance.now();
        state.longest = Math.max(state.longest, now - state.last);
        state.last = now;
      }, 25);
    });
    const startedAt = Date.now();
    await chooseFile(page, MILLION_ROW_PARQUET);
    await expect(page.getByRole("heading", { name: "prices-1m.parquet", exact: true })).toBeVisible({
      timeout: 90_000,
    });
    const elapsed = Date.now() - startedAt;
    const longest = await page.evaluate(
      () => (window as unknown as { heartbeat: { longest: number } }).heartbeat.longest,
    );
    console.log(`[phase 1] 1M Parquet: ready in ${elapsed} ms, longest main-thread gap ${Math.round(longest)} ms`);
    expect(longest).toBeLessThan(500);

    await expect(page.getByText("1,000,000 rows", { exact: false }).first()).toBeVisible();
    const table = page.getByRole("table", { name: "Column profile" });
    await expect(table.getByRole("row", { name: /^price DOUBLE|^price DECIMAL/ })).toContainText("1.0%");
  });

  test("serves the engine and guard extension from this site only", async () => {
    const origin = new URL(page.url()).origin;
    const external = requests.filter((url) => !url.startsWith(origin) && !url.startsWith("blob:") && !url.startsWith("data:"));
    expect(external).toEqual([]);
    for (const extension of ["json", "parquet"]) {
      expect(requests.some((url) => url.endsWith(`/duckdb-ext/v1.4.3/wasm_eh/${extension}.duckdb_extension.wasm`))).toBe(true);
    }
    expect(requests.some((url) => url.includes("/duckdb/1.32.0/duckdb-eh.wasm"))).toBe(true);
    await expect(page.getByText("DuckDB v1.4.3", { exact: false })).toBeVisible();
  });

  test("finds and fixes a defect across every row", async () => {
    await expect(page.getByText("KG 999,000 · kg 1,000")).toBeVisible();
    await expect(page.getByText("0 of 1 fixed")).toBeVisible();
    const startedAt = Date.now();
    await page.getByRole("button", { name: "Merge spellings", exact: true }).click();
    await expect(page.getByText("1 of 1 fixed")).toBeVisible();
    await expect(page.getByText("Updating the cleaned table…")).toHaveCount(0, { timeout: 30_000 });
    console.log(`[phase 2] 1M fix applied and re-profiled: ${Date.now() - startedAt} ms`);
  });

  test("queries all rows and stays responsive", async () => {
    await page.getByRole("link", { name: "Open SQL Lab" }).click();
    await expect(page.getByRole("heading", { name: "Query console" })).toBeVisible();
    const startedAt = Date.now();
    await runQuery(page, "SELECT region, count(*) AS n, round(avg(price), 2) AS mean FROM prices_1m GROUP BY region ORDER BY region");
    await expect(page.getByText("5 rows returned")).toBeVisible({ timeout: 30_000 });
    console.log(`[phase 1] 1M aggregate through guard: ${Date.now() - startedAt} ms`);
    const result = page.getByRole("table", { name: "Query result rows" });
    await expect(result.getByRole("row", { name: /Region A/ })).toContainText("200,000".replace(",", ""));
  });

  test("queries see the fixed values", async () => {
    await runQuery(page, "SELECT count(DISTINCT unit) AS units, count(*) AS n FROM prices_1m");
    await expect(page.getByRole("table", { name: "Query result rows" }).getByRole("row").nth(1)).toHaveText(/1\s*1000000/);
  });

  test("shows a query that passes the guard and fails in the engine", async () => {
    await page.getByRole("button", { name: "One with a mistake" }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.getByText("The engine could not run that")).toBeVisible();
    await expect(page.getByText(/no_such_column/).last()).toBeVisible();
    await expect(page.getByText("The guard passed it")).toBeVisible();
  });

  test("shows a query the guard refuses", async () => {
    await page.getByRole("button", { name: "One the guard blocks" }).click();
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await expect(page.getByText("Refused before it ran")).toBeVisible();
    await expect(page.getByText("Only one read-only SELECT can run here.")).toBeVisible();
  });

  for (const sql of [
    "DROP VIEW prices_1m",
    "SELECT 1; DROP VIEW prices_1m",
    "SELECT * FROM read_parquet('colophon-files/file-1.parquet')",
    "SELECT * FROM 'colophon-files/file-1.parquet'",
    "SELECT * FROM prices_1m_raw",
    "SELECT * FROM query('SELECT 1')",
    "SELECT * FROM duckdb_settings()",
    "SELECT * FROM information_schema.tables",
    "COPY prices_1m TO 'out.csv'",
  ]) {
    test(`refuses in the browser: ${sql}`, async () => {
      await runQuery(page, sql);
      await expect(page.getByText("Refused before it ran")).toBeVisible();
    });
  }

  test("the table survives every refused statement", async () => {
    await runQuery(page, "SELECT count(*) AS n FROM prices_1m");
    await expect(page.getByRole("table", { name: "Query result rows" })).toContainText("1000000");
  });

  test("Ctrl+Enter runs the query", async () => {
    await page.getByLabel("query.sql").fill("SELECT 1 AS one");
    await page.getByLabel("query.sql").press("Control+Enter");
    await expect(page.getByText("1 row returned")).toBeVisible();
  });

  test("a very wide result is refused rather than hanging the tab", async () => {
    await runQuery(page, "SELECT * FROM prices_1m");
    await expect(page.getByText("more than 50,000 rows", { exact: false })).toBeVisible({ timeout: 30_000 });
  });

  test("a runaway query is stopped and the console still works", async () => {
    const startedAt = Date.now();
    await runQuery(page, "SELECT count(*) AS n FROM prices_1m a CROSS JOIN prices_1m b WHERE a.price + b.price < 0");
    await expect(page.getByText("stopped because it took too long", { exact: false })).toBeVisible({ timeout: 60_000 });
    console.log(`[phase 1] runaway query stopped after ${Date.now() - startedAt} ms`);

    await runQuery(page, "SELECT count(*) AS n FROM prices_1m");
    await expect(page.getByRole("table", { name: "Query result rows" })).toContainText("1000000", { timeout: 60_000 });
  });

  test("the dashboard runs on all the rows", async () => {
    await page.getByRole("link", { name: "Dashboard", exact: true }).click();
    const rows = page.getByRole("listitem").filter({ has: page.getByText("Rows", { exact: true }) });
    await expect(rows).toContainText("1,000,000", { timeout: 30_000 });
  });

  test("removing the file returns to the empty boards", async () => {
    await page.getByRole("link", { name: "Dataset", exact: true }).click();
    await page.getByRole("button", { name: "Remove this file" }).click();
    await expect(page.getByRole("heading", { name: "Start with a dataset." })).toBeVisible();
  });
});

test("reads a CSV with awkward column names and stays accessible", async ({ page }) => {
  test.setTimeout(60_000);
  await skipPreload(page);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/dataset");
  await chooseFile(page, csv("Odd File (1).csv", 'name,"a""b; DROP TABLE x",price\nAna,1,2.5\nBen,,3.5\n'));
  await expect(page.getByRole("heading", { name: "Odd File (1).csv", exact: true })).toBeVisible({
    timeout: 45_000,
  });
  const profile = page.getByRole("table", { name: "Column profile" });
  await expect(profile.getByRole("rowheader", { name: 'a"b; DROP TABLE x' })).toBeVisible();
  await expect(profile).toContainText("50.0%");
  expect(await axeViolations(page)).toEqual([]);

  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.getByRole("link", { name: "Open SQL Lab" }).click();
  await expect(page.getByLabel("query.sql")).toHaveValue(/odd_file_1/);
  await page.getByRole("button", { name: "Run", exact: true }).click();
  await expect(page.getByText("2 rows returned")).toBeVisible();
  expect(await axeViolations(page)).toEqual([]);
});

const ENGINE_FILES = [
  { part: "worker", url: /duckdb-browser-.*\.worker\.js/ },
  { part: "main file", url: /duckdb-(?:eh|mvp)\.wasm/ },
  { part: "guard extension", url: /json\.duckdb_extension/ },
];
const smallFile = { name: "small.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") };

for (const { part, url } of ENGINE_FILES) {
  test(`an engine whose ${part} cannot load says so, and opening the file again works`, async ({ page }) => {
    test.setTimeout(120_000);
    await skipPreload(page);
    await page.route(url, (route) => route.abort());
    await page.goto("/dataset", { waitUntil: "networkidle" });
    await chooseFile(page, smallFile);
    // A start is tried twice, and the extension is asked for only once the 34 MB main file has arrived. With the
    // whole suite downloading it from a new server, each arrival takes 4 to 6 seconds, so 15 was too close.
    await expect(page.getByText("The query engine could not start. Check your connection", { exact: false })).toBeVisible({
      timeout: 45_000,
    });
    await page.unroute(url);
    await chooseFile(page, smallFile);
    await expect(page.getByRole("heading", { name: smallFile.name, exact: true })).toBeVisible({ timeout: 45_000 });
  });
}

test("an engine start that goes quiet is tried again", async ({ page }) => {
  test.setTimeout(90_000);
  await skipPreload(page);
  let asked = 0;
  // The first worker never gets its script and never hears why.
  await page.route(ENGINE_FILES[0].url, (route) => (++asked === 1 ? undefined : route.continue()));
  await page.clock.install();
  await page.goto("/dataset");
  await chooseFile(page, smallFile);
  await expect.poll(() => asked).toBe(1);
  await page.clock.fastForward(20_000);
  await expect(page.getByRole("heading", { name: smallFile.name, exact: true })).toBeVisible({ timeout: 45_000 });
  expect(asked).toBe(2);
});

test("explains an unsupported or unreadable file", async ({ page }) => {
  test.setTimeout(60_000);
  await skipPreload(page);
  await page.goto("/dataset");
  await chooseFile(page, { name: "notes.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await expect(page.getByRole("heading", { name: "That file could not be read." })).toBeVisible();
  await expect(page.getByText("This file type is not supported", { exact: false })).toBeVisible();

  await chooseFile(page, { name: "broken.parquet", mimeType: "application/octet-stream", buffer: Buffer.from("not parquet") });
  await expect(page.getByRole("main").getByText("broken.parquet").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "That file could not be read." })).toBeVisible({ timeout: 45_000 });
  await expect(page.locator("pre")).not.toBeEmpty();
});
