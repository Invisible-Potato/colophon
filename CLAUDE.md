# CLAUDE.md — Colophon

You are helping build **Colophon**, and this file is everything you need to start. Read it fully before writing code.

**What it is.** A web-based analytical workspace: you ask a question about a dataset in plain English and get the answer **with its receipts** — the SQL that produced it, the rows behind every figure, the exact bytes sent to the model, and the checks that ran.

**The thesis, which every decision serves:** *anyone can build an AI that answers questions; this one tells you how often it is wrong, and shows you the evidence for every answer it gives.*

**Capstone title:** *Colophon: A Web-based Analytical Workspace with Agentic Query Generation and Published Self-Evaluation.*

This is a portfolio capstone, not a product for real personal data. Public demo datasets only.

---

## 0. Where things stand

- **Scope: seven surfaces, by the owner's decision on 2026-12-26.** Landing, Dataset, Analyst, Dashboard, Pivot Tables, SQL Lab and the accuracy page. Reports, OCR Center, Data Sources, Sign in and Settings were previews with sample content. They were deleted, with phases 10–12. Git history before that date keeps them. See §11.
- **Design: finished.** Twelve surfaces were drawn, on a Claude Design canvas: https://claude.ai/artifact/QVNVWk92yTYt2AWGKq73M4
- **Design tokens: finished, v3.** `project/tokens.json` at https://claude.ai/artifact/5c2sTrRgwjHSd8z9hB1sES, copied to `design/tokens.json` — the only source of colour, type, spacing, radius, shadow and motion values. `design/README.md` maps boards to routes and says which source wins when they disagree.
- **Code: every phase that was kept is done: 0–9, 13, the deploy and 14. The first published run got 25 of 28 held-out questions right (89%, 95% interval 75–100%), and ten experiments are compared with it on the accuracy page.** The bundled dataset is WFP's Philippines food prices (CC BY-IGO), with UNFPA's province population for two-table questions, a labelled practice copy for cleaning questions, and a 56-question gold set in `harness/gold/wfp.yaml`. A first visit to the workspace opens the bundled WFP file (`lib/bundled.ts`), so every page starts on real data. No page shows sample content, and `lib/sample/` is gone. Removing the dataset, or a failed download, shows the empty boards, and the removal is remembered.
- **Real now:** DuckDB runs in a browser worker from our own origin. Dataset loads and profiles a real CSV, TSV, JSON or Parquet file, detects six kinds of defect, and applies fixes that can be undone and that replay when the same file is reopened. SQL Lab runs real queries through the guard. The Analyst asks the model through `/api/ask` behind a shared rate limit, runs the SQL through the guard, repairs a failure at most twice, and shows the timeline and the exact bytes sent. Each answer is written in the browser from the result, with figures that open their rows, checks, a chart and all five receipt tabs. Clarify options and the nearest answerable question re-ask, starters are built from the columns, meanings are suggested from names and confirmed, and a second table joins on a key proposed from shared values. Pivot Tables and the Dashboard are built from the loaded file's columns, a pivot cell opens its rows, and pinned charts re-run on the loaded data. The harness asks the gold questions through the Analyst's own loop under Node and scores them on the same engine; `/accuracy` renders `public/results.json`, or names the missing run.
- **Phase 13, 2026-12-28:** an answer can be shared as a link or saved as Markdown. A link holds the question, plan, SQL, fix ids and fingerprints, never the result or a row; opening one never asks the model (`docs/BUILD.md` §13). Thirty attacks are published on `/accuracy`, none got through (§10).
- **Security headers, 2026-12-28:** a page can fetch from and post to this site only, and runs only its own scripts, enforced by the browser and tested against six attacks (`docs/BUILD.md` §2).
- **SQL guard: built, tested and connected.** `lib/agent/guard.ts` and `lib/duck/client.ts` are tested against real DuckDB-WASM under Node and in a real browser.
- **Live since 2026-12-29: https://colophon-nine.vercel.app** (Vercel Hobby). Every push to `main` deploys to it, even if GitHub's checks fail, so run the checks first. A changed setting on Vercel takes effect only after a redeploy.
- **Phase 14, 2026-12-30:** Nexora's own code was asked the same 36 questions. Where both can express the answer it is a tie, 17 of 19 against 16: 3 wins, 14 ties, 2 losses. `docs/CASE-STUDY.md` tells it, `docs/comparison.json` is the record, and CI fails if their figures differ (`docs/BUILD.md` §14). Never write that Colophon is more accurate than Nexora: this does not show it.
- **Real names, 2026-12-30:** when an answer finds nothing, the names the data has are looked up in the tab and offered (`lib/agent/names.ts`, `docs/BUILD.md` §9). When none is close, the model is asked for other names of what was searched for (`lib/agent/other-names.ts`), and those are looked up in the tab. On new names it finds 20 of 23 English, 10 of 19 Philippine and 7 of 7 older region names (`docs/names-2.json`). Don't claim more. Choosing one runs the same SQL with it and asks no model. **Never send a chosen or offered name in a request:** it is a value from the data (rule 3).
- **One score describes one model and one set of instructions, so changing either makes the published run out of date;** `run.py` refuses to resume a run on another model. **Never tune on the test split**, including on the misses and the experiments the accuracy page now lists: they measure, and no default is chosen from them.

**`docs/BUILD.md` (the full implementation spec, 24 sections) and `docs/TRACKER.md` (status and open decisions) are in this repo.** The other specs live in the owner's Claude project: `PROJECT.md` (charter), `STYLE.md` (composition rules), `README.md` (the UI brief for the twelve drawn screens), `README-06` (the argument and statistics plan), `SECURITY-REVIEW.md`.

**Ask the owner to paste any of those into `docs/` when you need the detail.** For the gold-set format, read `docs/BUILD.md` §14 rather than inventing it.

---

## 1. How to work with me on this

- **The design is decided. Don't redesign it.** If a screen seems wrong, say so; don't quietly build something else.
- **Open decisions are the owner's** (§10). If one blocks you, stop and ask. Never pick one silently.
- **Phases have acceptance lines** (§8). Don't start the next until the current one passes.
- **If a rule here can't be implemented, say so and stop.** Then fix this file in the same change, so the next session reads the truth. Three of this project's docs were already rewritten because the designs had overtaken them.
- **Don't invent numbers.** The file limits (150 MB, 1,000,000 rows) came from measurement (`docs/BUILD.md` §16) and live in `lib/limits.ts`; change them there, after measuring again.

---

## 2. The twelve rules that are not negotiable

Break any of these and the project loses the thing that makes it worth building.

1. **No hex, no magic numbers.** `design/tokens.json` → `scripts/tokens.ps1` → `app/tokens.css` + `lib/tokens.ts`. Never retype a value into a component.
2. **Every SQL statement goes through `runGuarded`.** Model output, a user edit, a share link, a pivot aggregate. See §6.
3. **No row value ever enters a model request.** The payload is column names and types only, and a test proves it (§7). This test is the project's central claim — if it fails, fix the code, never the test.
4. **`SentRecord.body` is the literal request body.** Serialise once, send that string, store that string. Never build a prettier "display version" — the Sent tab shows the actual bytes.
5. **A cleaning fix is a view expression, never an `UPDATE`.** The raw table survives, undo works, and the diff between raw and cleaned is the evidence an answer links to.
6. **Never write "fully private" or "nothing leaves your device".** The claim is two sentences: *files you open are read on this device. Your question and the column names are sent when you ask.* A test fails the build if copy drifts (§7).
7. **Four categorical chart slots, maximum.** A fifth series folds into an Other bucket or gets faceted — never a generated hue. The previous eight-slot palette failed colour-vision checks outright and was cut.
8. **No circled numerals** (`①②③`). They read as badges. Plain numerals only where order is the content (the agent loop, the three-step sequences).
9. **Status is never colour alone.** Glyph plus word, every time.
10. **A failure stays in the record after it is repaired.** The Run step keeps its error, the Repair step sits beside it. A failure that disappears once fixed is not evidence.
11. **Rate limits live in a shared store.** In-memory counters are per-instance on Vercel and cap nothing.
12. **`prefers-reduced-motion: reduce` switches off every animation,** and nothing conveys meaning by movement alone.

---

## 3. Repo layout

```
colophon/
├─ CLAUDE.md                      this file
├─ LICENSE                        MIT, for the code; the data keeps its own licence
├─ .gitattributes                 day one: * text=auto eol=lf
├─ app/
│  ├─ layout.tsx                  fonts, theme bootstrap, <html data-theme>
│  ├─ tokens.css                  GENERATED — never hand-edit
│  ├─ page.tsx                    landing
│  ├─ accuracy/
│  ├─ (workspace)/                layout.tsx adds the shared frame; URLs omit this folder
│  │  ├─ dataset/   analyst/   dashboard/   pivot/   sql/
│  │  └─ ui-review/               component check page; 404 in normal production builds
│  └─ api/
│     ├─ ask/route.ts             the model call
│     └─ keep-alive/route.ts      one write a day, called by Vercel only, so Upstash keeps the free store
├─ components/                    RENDER ONLY. No SQL, no payloads.
│  ├─ AnswerCard/  AgentTimeline/  CleanPanel/  PivotGrid/  WorkspaceFrame/
│  ├─ Landing/  Screen/           page sections · shared screen parts, loading and the dataset panel
│  └─ ui/                         Button · Chip · Table · Segmented
├─ lib/                           ALL LOGIC LIVES HERE
│  ├─ types.ts                    the contracts in §5
│  ├─ tokens.ts                   GENERATED — for Vega specs
│  ├─ theme.ts  nav.ts            theme preference · workspace navigation
│  ├─ status.ts  format.ts        status glyphs · display helpers
│  ├─ limits.ts                   the file sizes the Dataset page states
│  ├─ security-headers.ts         what a page may run and contact: this site only
│  ├─ cache-headers.ts            which engine files a browser keeps without asking again
│  ├─ zod.ts                      zod with generated code off; import `z` from here
│  ├─ sample-state.ts             whether the visitor keeps the bundled dataset
│  ├─ landing.ts  results.ts           landing content · the results.json contract the accuracy page renders
│  ├─ bundled.ts                    the dataset a first visit opens, and when to open it
│  ├─ duck/     client (runGuarded) · sql-quote · browser (worker) · session · load · join · arrow · config
│  ├─ store.ts  this browser's IndexedDB: recipes, meanings and pins, by file hash
│  ├─ columns.ts  pivot.ts  dashboard.ts  queries.ts  pins.ts  handoff.ts   column roles · pivot SQL · dashboard plan · SQL Lab's starting queries · pins · page hand-off
│  ├─ clean/    detect · apply (view builder) · recipe
│  ├─ agent/    schema (instructions, wire shapes) · payload · guard · run (the loop) · replay (a shared link, no model) · names (the real names when a search finds nothing, no model) · other-names (asks the model for other names when none is close) · context · checks · answer · analysis · meanings · starters
│  ├─ server/   code that must never reach the browser: ratelimit · model · results
│  ├─ copy/     claims.test.ts
│  ├─ chart.ts  result shape → Vega-Lite, four-slot cap
│  ├─ share.ts  shared-link.ts    a link ⇄ the URL fragment, and the link now open. A link holds no result and no row
│  ├─ share-picture.ts  the words and score on the picture other sites show beside a link
│  ├─ markdown.ts  one answer as a Markdown file
│  └─ redteam.ts   the redteam.json contract the accuracy page renders
├─ harness/     gold/ (wfp.yaml, adversarial.yaml, names.yaml, names-2.yaml, data/) · goldset.py · datasets.py · check_gold.py · redteam.py · run.py · score.py · experiments.yaml · experiments.py · comparison.yaml · compare.py · names.py · test_scoring.py   (never in the request path)
│               runner/ (the Analyst's loop under Node, started by run.py) · vitest.config.mts · runs/ and reference/ (gitignored; reference/ holds Nexora's own files, never commit them)
├─ public/      datasets/ (+ licence README) · results.json · redteam.json · duckdb/ (copied, gitignored) · duckdb-ext/ (vendored, committed)
├─ design/      tokens.json (v3) · README.md (board-to-route map, source precedence)
├─ e2e/         Playwright and axe tests, in three browsers · test.ts (import `test` and `expect` from here) · browsers.ts (where browsers differ) · perf/ (size and row measurements, npm run perf)
├─ test/        fixtures/ (data files the tests load) · node-duckdb.ts (real engine for unit tests)
├─ scripts/     tokens.ps1 · copy-duckdb.mjs · lock-scripts.mjs (after every build) · icon.mjs (draws the site's icon, by hand) · share-picture.mjs (draws the picture beside a shared link, by hand) · drawing.mjs (what both share) · build-adapter.mjs (the same step on Vercel) · check-limiter.mjs · eval.ps1 · save-upstash.ps1
├─ docs/        BUILD.md · TRACKER.md · CASE-STUDY.md · comparison.json (written by compare.py) · names.json, names-2.json (rounds 1 and 2, written by names.py) · images/
└─ .github/workflows/  ci.yml (every push) · evaluate.yml (by hand until billing is on; opens a PR with results.json)
```

**Five structural rules, because these are the ones that rot quietly:**

1. **`lib/` thinks, `components/` draws.** A component that builds a SQL string or assembles a payload is in the wrong place — that is how the payload test passes while the real request carries rows.
2. **`lib/duck/client.ts` is the only door to the engine.** Everything calls `runGuarded`, and ESLint keeps `@duckdb/duckdb-wasm` inside `lib/duck`. One file to audit instead of twelve.
3. **Two generated files** — `app/tokens.css` and `lib/tokens.ts`. Hand-editing either is how the design system and the code drift apart, which has already happened once here.
4. **Every file in `lib/server/` starts with `import "server-only"`,** so importing it from browser code fails the build instead of leaking a secret.
5. **Nothing in the browser contacts another site or compiles code at run time.** The security headers refuse both (`docs/BUILD.md` §2). When a library breaks under them, find its mode that complies; don't loosen the policy.

---

## 4. Stack

Next.js 16 · TypeScript `strict: true` · Tailwind 4 (CSS-first, tokens as `@theme` vars) · **DuckDB-WASM 1.32 (engine 1.4.3) in a Web Worker** · Vega-Lite · plain CSS for all animation · Upstash Redis (rate limits) · zod · Vercel Hobby · Python 3.12 + `uv` for the harness.

No Docker, no WSL2, no Makefiles. Windows and PowerShell.

### Prerequisites — check these before phase 0

Next.js 16 has hard version floors. On Node 18 the install fails with a message that does not obviously say why.

```powershell
node --version      # must be >= 20.9.0  (Next 16 dropped Node 18)
npm --version       # >= 10
uv --version        # any recent
uv python find 3.12 # harness only, never in the request path; uv installs it if missing
git --version
```

| Tool | Required | Notes |
|---|---|---|
| **Node.js** | **≥ 20.9.0** | Next.js 16's documented minimum. This project uses Node 24, pinned with `"engines": { "node": "24.x" }` in `package.json` plus an `.nvmrc`, so Vercel builds on the same version you develop on |
| **npm** | ≥ 10 | Ships with Node 20+ |
| **TypeScript** | **≥ 5.1**, pin `~5.9` | Next.js 16's minimum is 5.1; `create-next-app` installs current. `strict: true`, no exceptions |
| **React** | 19.2+ | Installed by Next.js 16 — do not pin it separately |
| **Python** | 3.12 | The evaluation harness only. Managed by `uv`, so no venv rituals |
| **uv** | latest | `pip install uv` or the standalone installer |

**Versions to pin explicitly** (everything else takes current):

```
next@16.4.6              @duckdb/duckdb-wasm@1.32.0  (exact; npm has no 2.x)
typescript@~5.9          apache-arrow@^17            (duckdb-wasm's own range)
tailwindcss@^4           zod@^4.6.7                  (3.x has an open advisory)
@types/node@^24          duckdb==1.4.3               (Python, in harness/)
eslint-config-next@16.4.6                            (matches next)
```

`apache-arrow` is the one that bites: install the range `@duckdb/duckdb-wasm` declares in its `dependencies`, not the newest, so only one copy is installed. A mismatch surfaces as unreadable result tables rather than an install error.

**The harness and the browser must run the same DuckDB engine.** DuckDB-WASM 1.32.0 contains engine 1.4.3, so the harness pins Python `duckdb==1.4.3`. Change them together, or the published accuracy describes an engine users are not running. The npm package version and the engine version are different numbers: check with `SELECT library_version FROM pragma_version()`.

**Two dependencies must stay lazy** or the performance budget is fiction: DuckDB (on the pages that query) and `vega-embed` (when a chart is drawn).

**Pick Vega-Lite over Recharts:** the agent proposes a chart spec as data, and a Vega-Lite spec *is* data. Recharts would mean generating JSX.

---

## 5. Core contracts — write these first

```ts
// lib/types.ts
export type Analysis = {
  id: string;
  datasetHash: string;        // sha-256 of the loaded bytes, first 16 hex
  datasetOrigin: 'file' | 'bundled';   // provenance, shown in the UI
  recipeId: string | null;    // the cleaning recipe in force when this ran
  fixesApplied: number;       // drives "computed after 3 fixes"
  question: string;
  plan: string[];
  sql: string;
  tables: string[];           // one or two; a join analysis names both
  editedByUser: boolean;
  result: ResultTable;
  resultHash: string;         // order-insensitive unless the question asked for order
  checks: Check[];
  sent: SentRecord[];         // one per model call, in order
  chart: VegaLiteSpec | null;
  answer: string;
  cost: { ms: number; tokens: number; usd: number; model: string };
  promptVersion: string;
  at: string;                 // ISO 8601
};

export type AgentStep = {
  n: '1' | '2' | '3' | '4' | '4b' | '5' | '6';     // plain numerals — rule 8
  label: 'Understand' | 'Plan' | 'Write SQL' | 'Run' | 'Repair' | 'Check' | 'Explain';
  detail: string;
  ms: number;
  status?: 'good' | 'warning' | 'serious' | 'critical';
};

export type Check = {
  kind: 'good' | 'warning' | 'serious' | 'critical';
  label: string;              // "Coverage uneven"
  detail: string;             // "2 districts have under 3 months of data"
  ms: number;
};

export type SentRecord = {
  purpose: 'plan' | 'repair' | 'explain' | 'meanings' | 'names';   // 'explain' is never sent: decision 6
  body: unknown;              // the literal object that was serialised
  bytes: number;              // Blob size of JSON.stringify(body)
  at: string;
};

export type Fix = {
  id: string;
  column: string | '*';
  defect: 'date-format' | 'totals-row' | 'numeric-as-text' | 'case-variants'
        | 'trailing-space' | 'null-sentinel';
  evidence: string;           // what the user was shown: '15/04/2023 beside 2023-04-15'
  affected: number;
  state: 'applied' | 'left' | 'undone';
  sql: string;                // the expression, kept as a record and never executed
  params?: {                  // checked against allow-lists by the view builder
    formats?: string[];       // date-format: the formats found in this column
    keyColumns?: string[];    // totals-row: columns that are empty or say "total"
  };
};

export type CleaningRecipe = {
  id: string;
  datasetHash: string;        // binds a recipe to a file's bytes, not its name
  fixes: Fix[];
  at: string;
};
```

---

## 6. The SQL guard

**Layer 0: the guard runs on every statement before execution, whatever its origin.**

```ts
// lib/duck/client.ts — the only place a query reaches the engine
const { runGuarded } = createSqlClient(engine, () => loadedTableNames);
await hardenEngine(engine, options);     // once, before any query
const outcome = await runGuarded(sql);   // ok · refused · failed · too-large · timed-out
```

**Status:** built and connected. `lib/duck/guard.engine.test.ts` tests it under Node, and downloads the `json` extension to do so. `e2e/engine.spec.ts` tests it in a real browser, where the extensions come from our own origin.

Four layers, in order:

1. **Parse, don't regex.** DuckDB hands you the AST through `json_serialize_sql`. It rejects a bound parameter, so pass the text through `quoteStringLiteral`. Reject unless the result is a single `SELECT` (a `WITH` whose body is a select counts). Any `INSERT`, `UPDATE`, `DELETE`, `ATTACH`, `COPY`, `CREATE`, `PRAGMA`, `SET`, `CALL`, `EXPORT`, or multiple statements → refuse, show the SQL, and say why in one sentence. On engine 1.4.3 a non-`SELECT` comes back as `{"error":true,...}` rather than throwing, and `SELECT 1; SELECT 2` comes back with `error:false`, so check both `error` and that `statements` has exactly one entry.
2. **Read limits, walked over the AST, not the text.** Implemented in `lib/agent/guard.ts`. Functions that reach files, the network, settings or the catalog are denied, including `read_*`, `glob`, `query`, `query_table`, `json_execute_*`, `duckdb_*` and `pragma_*`. Table functions are allow-listed to `unnest`, `range` and `generate_series`. Tables must be loaded tables or CTEs with no schema or catalog, which also stops `FROM 'file.csv'`. `DESCRIBE`, `SHOW` and `SUMMARIZE` are refused.
3. **Session flag, at startup, last:** in the browser, set the same-origin extension repository, run `LOAD json;` and `LOAD parquet;`, set `allowed_directories` to `colophon-files`, and only then run `SET enable_external_access = false;`. Order matters. `json_serialize_sql` and Parquet reading are extensions that DuckDB-WASM 1.32.0 does not have loaded at start, and the flag also blocks extension loading. The flag is database-wide and cannot be turned back on while the database runs. `docs/BUILD.md` §8 has the details.
4. **Caps.** Wrap as `SELECT * FROM (<sql>) LIMIT 50001`, with line breaks inside the brackets, and guard the wrapped text too. If 50001 rows come back, tell the user the result is too wide rather than hanging the tab. Ten-second timeout, then `cancelPendingQuery()` gets one second. A busy single-threaded worker cannot answer it, so no answer means terminate the worker and rebuild.

**One narrow exception:** the cleaning view builder issues `CREATE OR REPLACE VIEW`. It takes a `Fix[]`, never a string, and it rebuilds each step from fixed templates without reading `Fix.sql`, so no arbitrary SQL can enter, even from a tampered recipe. Keep it that way, and build its names and values with `quoteIdentifier` and `quoteStringLiteral`. The defect checks are ordinary guarded queries, using a client that can read only the raw table.

**Everywhere else:** user input never becomes SQL by string building. Identifiers that cannot be parameters are checked against an allow-list and then quoted. ESLint keeps `@duckdb/duckdb-wasm` inside `lib/duck`.

**SQL Lab shows this machinery to the user on purpose** — three states: a query that runs, one the guard refuses with its real error, one that passes the guard and fails in the engine. Keep the error text real.

---

## 7. The two tests that are the product

```ts
// lib/agent/payload.test.ts — rule 3
it('never includes a row value', async () => {
  const { schema, rows } = await loadFixture('food-prices-sample.csv');
  const body = buildPlanPayload('which district rose fastest?', schema, {});
  const json = JSON.stringify(body);
  for (const value of distinctValues(rows)) {
    expect(json).not.toContain(String(value));   // every cell, not a sample
  }
});
```

`ColumnMeta` carries sample values for the profile UI. **The payload builder must not read them.** Run the same assertion over both tables of a two-table question.

```ts
// lib/copy/claims.test.ts — rule 6. Walks every .ts/.tsx under app/, components/ and lib/.
const BANNED = [
  { re: /fully private|completely private|entirely private/i, why: 'The question and column names are sent.' },
  { re: /nothing (?:ever )?leaves (?:this|your) (?:device|browser)/i, why: 'The question and column names do.' },
  { re: /no data is (?:ever )?(?:sent|uploaded|transmitted)/i, why: 'Column names are data.' },
  { re: /your data (?:never|does not) touch(?:es)? (?:a|our) server/i, why: 'The question passes through /api/ask.' },
  { re: /100% (?:local|private|on-device)/i, why: 'Asking a question is not.' },
  { re: /end-to-end encrypted/i, why: 'Nothing here is.' },
  { re: /(?:files|rows|data) stays? on (?:this|your) device/i, why: 'Use the approved claim: files you open are read on this device.' },
];
```

Approved forms: *files you open are read on this device* · *your question and the column names are sent when you ask*.

---

## 8. Build order

Each ends with something demonstrable. **Do not start the next until the acceptance line passes.**

| Phase | Build | Done when |
|---|---|---|
| 0 | Repo, `.gitattributes`, `.gitignore` check, `lib/types.ts`, import-boundary lint rules | `npm run build` and `npm test` pass, and the code is on GitHub |
| 1 | DuckDB worker, file load with progress, profile, SQL Lab (all three states) | 1M-row Parquet loads and queries without freezing the tab |
| 2 | Cleaning engine: detectors, view builder, undo, recipe | A defect is detected, fixed, undone, and the recipe replays on reload |
| 3 | `/api/ask` with shared rate limiting, structured output, guard, repair loop, agent timeline, Sent tab | A failed query repairs itself, both steps stay in the record, the limiter holds across concurrent instances |
| 4 | Answer card: five tabs, click-a-figure-to-rows, checks, auto chart, "computed after N fixes" | The payload and phrase tests both pass in CI |
| 5 | Clarify and unanswerable paths, meanings strip, second table + join key | All three outcomes reachable from the chips; a two-table question answers |
| 6 | Dashboard and Pivot Tables | Both render from the loaded file's columns alone; a pivot cell opens its rows |
| 7 | Gold set incl. two-table, `requires_cleaning` and adversarial; dev/test split | 40+ questions with reference SQL, split recorded |
| 8 | Harness, `results.json`, `/accuracy`, scheduled workflow | The page renders a real run and names a missing one |
| 9 | Experiments, one factor at a time, incl. raw vs cleaned | Configuration table with paired effect sizes; the cleaning gap published |
| ~~10–12~~ | Accounts and sync, Reports and OCR, the database relay | **Dropped by the owner on 2026-12-26.** The numbers are not reused |
| 13 | Share links with guard + inflate cap, Markdown export, a11y pass, red team | axe clean on all seven routes in both themes; hostile links refused |
| Deploy | Vercel production deploy, with environment variables set | A stranger can open the URL, and the acceptance lines for phases 1, 3 and 13 still pass on the deployed app |
| 14 | Head-to-head (three bands), case study | Wins, ties, losses and the credit to the reference all reported |

**Progress: every phase above is done. What is left is in `docs/TRACKER.md`. `docs/BUILD.md` §23 has the proof from the live site, §14 describes the harness, the first published run, the experiments and the comparison; §10 the red team; §13 the links.**

Never present an invented accuracy figure or result as real.

**Deployment came after phase 13, by the owner's decision.** Phase 3's limiter check runs two local `next start` instances on different ports against the shared Upstash store.

**Phases 1–9 are the portfolio argument,** and phase 14 is where it is told.

### How phase 0 was set up

Kept for reference; this is already done. Run the prerequisite checks in §4 on a new machine — `node --version` below 20.9 stops you here.

```powershell
npx create-next-app@16.4.3 . --typescript --tailwind --app --eslint --no-src-dir --use-npm --import-alias "@/*" --disable-git --yes
npm i --save-exact next@16.4.6 @duckdb/duckdb-wasm@1.32.0
npm i -D --save-exact eslint-config-next@16.4.6
npm i apache-arrow@^17 zod@^4.6.7 vega vega-lite vega-embed
npm i idb
npm i @upstash/ratelimit @upstash/redis
npm i -D @types/node@^24 vitest @playwright/test @axe-core/playwright typescript@~5.9
npx playwright install chromium
cd harness; uv init --bare --python 3.12 --name colophon-harness --no-workspace; uv python pin 3.12; uv add duckdb==1.4.3 numpy pyyaml; cd ..
```

Then: `.gitattributes` with `* text=auto eol=lf` (or Windows line endings churn every diff) · **verify `.env*` is in `.gitignore`** before the first commit, don't assume · `lib/types.ts` from §5 · the ESLint `no-restricted-imports` rule for `@duckdb/duckdb-wasm` · push to a private GitHub repo.
---

## 9. Services and accounts

**No GCP.** An AI Studio key sits on a Google Cloud project behind the scenes, but nothing here touches the GCP console, billing, or Vertex AI. No AWS, no paid database.

| Service | Plan | From | For |
|---|---|---|---|
| GitHub | Free | P0 | Repo + Actions for the scheduled evaluation |
| Vercel | Hobby | Deploy step | Hosting, two route handlers, one daily cron job (`vercel.json`). **Non-commercial only** — a portfolio piece qualifies |
| Google AI Studio | Free, no billing | P3 | The model, behind `MODEL_ID` so a rename is a redeploy. `gemini-3.5-flash-lite` since 2026-12-26: it answers in 1–4 s, where `gemini-4-hydrogen` took up to two minutes and allowed 20 requests a day |
| Upstash Redis | Free | P3 | The shared rate-limit store |

**Three facts about those tiers that change the build:**

- **Free-tier model requests may be used by the provider to improve its products.** This project prints what it sends, so **the Sent panel must say so**, in one line beside the payload. Don't leave it to a privacy policy.
- **Upstash deletes a free database after 14 days without use.** It happened here, found on 2026-12-26, and its *Restore* only copies the data into a new database with a new address. `/api/ask` then refuses with a clear message and never calls the model, because an uncounted request is an uncapped one. The fix is a new database and its two values in `.env.local`, which the owner saves with `scripts/save-upstash.ps1`. On the live site, `/api/keep-alive` writes to it once a day (owner's decision, 2026-12-28).
- **Vercel Hobby stops serving rather than billing overages.** Pair it with a hard spending cap at the model provider: the worst case is an outage, not a bill.

```
MODEL_API_KEY=                     # server only, never NEXT_PUBLIC_
MODEL_ID=
DAILY_SALT=
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
CRON_SECRET=                       # Vercel only: 16+ random letters and digits, proves a daily call is Vercel's
```

### Commands

```powershell
npm run dev            # http://localhost:3000
npm run build          # must pass before any commit touching app/
npm run lint           # includes the DuckDB import boundary
npm run typecheck      # generates Next's route types first, so it works on a fresh checkout
npm test               # tokens, phrase claims, payload, SQL guard, cleaning, file loading, limiter, agent loop
npx playwright test --project=chromium    # e2e + axe, both themes, 1M-row engine proof; builds with COLOPHON_UI_REVIEW=1
npx playwright test    # the same in Chromium, Firefox and WebKit; run `npx playwright install firefox webkit` once. GitHub runs all three (BUILD.md §16)
npm run check:limiter  # after npm run build: two local servers, one Upstash store, no model quota spent
npm run test:live      # calls the real model, about three requests of quota; never in CI
npm run perf           # the size and row measurements (BUILD.md §16); generate files first with e2e/perf/make-files.py
node e2e/perf/phone.mjs visit   # the same on an Android phone over USB, also `files csv:10k ...`; not run on a phone yet (BUILD.md §16)
uv run --project harness python harness/check_gold.py      # validates the gold set and runs every reference query; in CI
uv run --project harness python harness/datasets.py <csv>  # rebuilds the bundled and practice data from WFP's CSV
./scripts/tokens.ps1   # regenerate tokens.css and lib/tokens.ts from design/tokens.json
node scripts/share-picture.mjs  # after a build: redraws the picture other sites show beside a link. Run it whenever results.json changes, or a test fails
node scripts/icon.mjs  # after a build: redraws app/favicon.ico, icon.png and apple-icon.png if the accent colour or the font changes
./scripts/eval.ps1    # resumes the unfinished test run, or starts one; -New starts over; writes public/results.json when finished
./scripts/save-upstash.ps1   # the owner runs this: saves a copied Upstash address and token in .env.local, printing neither
uv run --project harness python harness/run.py --split dev   # asks the real model; never --split test while tuning
uv run --project harness python harness/run.py --resume harness/runs/<run>   # continues a run the quota stopped
uv run --project harness python harness/test_scoring.py   # the comparison rules; in CI
uv run --project harness python harness/redteam.py check   # 30 attacks with a scripted model that obeys them; no model asked; in CI
uv run --project harness python harness/redteam.py run     # asks the real model, about two minutes; writes public/redteam.json
uv run --project harness python harness/compare.py check   # the comparison's rules are unchanged and the case study matches its record; in CI
uv run --project harness python harness/compare.py run     # after `fetch`: asks both tools again, about 12 minutes; then `table --run <folder>`
uv run --project harness python harness/names.py check     # both rounds of offered-name questions, and BUILD.md matches their records; in CI
uv run --project harness python harness/names.py run       # asks round 2, about fifteen minutes; then `table --run <folder>`
uv run --project harness python harness/experiments.py check   # the declared settings, and no data value in the meanings; in CI
uv run --project harness python harness/experiments.py run     # asks every setting not asked yet, about 3 minutes each; then `table` writes them to results.json
```

Open `/ui-review` under `npm run dev` to see every shared component. Run `npm run build` again after the browser tests before using `npm start`, so that page is hidden.

---

## 10. Open decisions — ask, never pick

1. **Encryption: no longer applies.** Accounts and sync were dropped (decision 7).
2. **Report formats: no longer applies.** Reports was dropped (decision 7).
3. **First visit: decided, preload, built 2026-12-02.** The workspace opens with the bundled WFP dataset loaded, so a visitor can ask at once. The empty boards remain for when a dataset is removed or fails to load. Landing must not load DuckDB or the sample.
4. **Size and row limits: decided, 150 MB and 1,000,000 rows** (2026-12-04), from the desktop perf table in `docs/BUILD.md` §16: the largest size at which every budget held for both CSV and Parquet. They are stated limits, not refusals: a larger file still opens, more slowly. `lib/limits.ts` holds them. The phone is still unmeasured.
5. **Light-mode twins: open.** Only Landing has a light board. Every built page already works and passes accessibility tests in both themes, so the decision is whether to keep workspace light mode without drawn boards.
6. **The written answer: decided, written in the browser** (2026-11-20). Step 6, Explain, makes no model call. The answer sentence is composed in `lib/` from the result table, the plan and the checks, so rule 3 holds with no exception and the payload test does not change. Never send a result, aggregated or not, to the model to have it explained.
7. **Scope: decided, seven surfaces** (2026-12-26). See §11.
8. **The model's quota: decided, free tier, no billing** (2026-12-28). It can never cost money. When the shared quota is used up, the Analyst says so and everything else keeps working.

---

## 11. What was dropped, and why it stays dropped

On 2026-12-26 the owner cut the project to the seven surfaces that work. Five previews went, with everything only they used:

| Dropped | What went with it |
|---|---|
| Sign in, Settings | Accounts, encrypted sync, Supabase, the user's own model key |
| Data Sources | The database relay, `pg`, `mysql2`, `/api/import` |
| OCR Center | `tesseract.js` |
| Reports | PDF, Word and Markdown reports. Markdown export of one answer stays in phase 13 |

**Do not bring any of these back without asking.** Two of them were the project's high-risk parts, and neither was ever security-reviewed: a relay that connects from our server to an address a user types, and a store that anyone with the public key can read unless its access rules are right. Either one needs its own review before a line is written. The old designs are in `docs/BUILD.md` §18–§22 before that date in git history.

---

## 12. What we owe the reference product

Colophon is measured against **Nexora** (MIT licensed, audited from source). One of its decisions was better than ours and is in use: a CI test that fails the build on absolute privacy claims. The case study credits it by name. We had also planned to adopt its browser-to-provider key handling, which went with Settings (§11).

Reading their source to verify our claims is legitimate. Copying their code, copy or design is not — and would defeat the positioning anyway. **The comparison is payload against payload, not adjective against adjective.**
