# CLAUDE.md — Colophon

You are helping build **Colophon**, and this file is everything you need to start. Read it fully before writing code.

**What it is.** A web-based analytical workspace: you ask a question about a dataset in plain English and get the answer **with its receipts** — the SQL that produced it, the rows behind every figure, the exact bytes sent to the model, and the checks that ran.

**The thesis, which every decision serves:** *anyone can build an AI that answers questions; this one tells you how often it is wrong, and shows you the evidence for every answer it gives.*

**Capstone title:** *Colophon: A Web-based Analytical Workspace with Agentic Query Generation and Published Self-Evaluation.*

This is a portfolio capstone, not a product for real personal data. Public demo datasets only.

---

## 0. Where things stand

- **Design: finished.** Twelve surfaces, 23 boards, every no-data state, on a Claude Design canvas: https://claude.ai/artifact/QVNVWk92yTYt2AWGKq73M4
- **Design tokens: finished, v3.** `project/tokens.json` at https://claude.ai/artifact/5c2sTrRgwjHSd8z9hB1sES, copied to `design/tokens.json` — the only source of colour, type, spacing, radius, shadow and motion values. `design/README.md` maps boards to routes and says which source wins when they disagree.
- **Code: phases 0–7 and the frontend are done. Phase 8 is built and waiting on its first test run.** The bundled dataset is WFP's Philippines food prices (CC BY-IGO), with UNFPA's province population for two-table questions, a labelled practice copy for cleaning questions, and a 56-question gold set in `harness/gold/wfp.yaml`. All 22 screen boards are built on the generated tokens, fonts, theme, workspace frame and shared components. A first visit to the workspace opens the bundled WFP file (`lib/bundled.ts`), so Dataset, Analyst, Dashboard, Pivot Tables and SQL Lab start on real data; Reports, OCR, Data Sources and Settings still show labelled sample content from `lib/sample/`. Removing the dataset, or a failed download, shows the empty boards, and the removal is remembered. Create account has details, passphrase and review steps, but no account is created.
- **Real now:** DuckDB runs in a browser worker from our own origin. Dataset loads and profiles a real CSV, TSV, JSON or Parquet file, detects six kinds of defect, and applies fixes that can be undone and that replay when the same file is reopened. SQL Lab runs real queries through the guard. The Analyst asks the model through `/api/ask` behind a shared rate limit, runs the SQL through the guard, repairs a failure at most twice, and shows the timeline and the exact bytes sent. Each answer is written in the browser from the result, with figures that open their rows, checks, a chart and all five receipt tabs. Clarify options and the nearest answerable question re-ask, starters are built from the columns, meanings are suggested from names and confirmed, and a second table joins on a key proposed from shared values. Pivot Tables and the Dashboard are built from the loaded file's columns, a pivot cell opens its rows, and pinned charts re-run on the loaded data. The harness asks the gold questions through the Analyst's own loop under Node and scores them on the same engine; `/accuracy` renders `public/results.json`, or names the missing run.
- **SQL guard: built, tested and connected.** `lib/agent/guard.ts` and `lib/duck/client.ts` are tested against real DuckDB-WASM under Node and in a real browser.
- **Not real yet:** a published test run (the free tier allows the model 20 requests a day, so the first run is resumed over several days with `scripts/eval.ps1`), the experiments (phase 9), Reports and OCR (phase 11), and nothing syncs. Reports still shows labelled sample content. Controls that need the backend say so when pressed. Deployment is deliberately last (§8).

**`docs/BUILD.md` (the full implementation spec, 24 sections) and `docs/TRACKER.md` (status and open decisions) are in this repo.** The other specs live in the owner's Claude project: `PROJECT.md` (charter), `STYLE.md` (composition rules), `README.md` (the UI brief, all twelve screens), `README-06` (the argument and statistics plan), `SECURITY-REVIEW.md`.

**Ask the owner to paste any of those into `docs/` when you need the detail.** For the OCR pipeline, the sync envelope, the relay's ten controls and the gold-set format, read `docs/BUILD.md` rather than inventing them.

---

## 1. How to work with me on this

- **The design is decided. Don't redesign it.** If a screen seems wrong, say so; don't quietly build something else.
- **Open decisions are the owner's** (§10). If one blocks you, stop and ask. Never pick one silently.
- **Phases have acceptance lines** (§8). Don't start the next until the current one passes.
- **If a rule here can't be implemented, say so and stop.** Then fix this file in the same change, so the next session reads the truth. Three of this project's docs were already rewritten because the designs had overtaken them.
- **Don't invent numbers.** `[SIZE LIMIT]` and `[ROW LIMIT]` are placeholders on purpose, waiting on real measurement.

---

## 2. The twelve rules that are not negotiable

Break any of these and the project loses the thing that makes it worth building.

1. **No hex, no magic numbers.** `design/tokens.json` → `scripts/tokens.ps1` → `app/tokens.css` + `lib/tokens.ts`. Never retype a value into a component.
2. **Every SQL statement goes through `runGuarded`.** Model output, a user edit, a share link, a pivot aggregate, the relay's import. See §6.
3. **No row value ever enters a model request.** The payload is column names and types only, and a test proves it (§7). This test is the project's central claim — if it fails, fix the code, never the test.
4. **`SentRecord.body` is the literal request body.** Serialise once, send that string, store that string. Never build a prettier "display version" — the Sent tab shows the actual bytes.
5. **A cleaning fix is a view expression, never an `UPDATE`.** The raw table survives, undo works, and the diff between raw and cleaned is the evidence an answer links to.
6. **Never write "fully private" or "nothing leaves your device".** The claim is two sentences: *files you open are read on this device; a database import passes through our server, and that page says so.* Plus: *your question and the column names are sent when you ask.* A test fails the build if copy drifts (§7).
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
├─ .gitattributes                 day one: * text=auto eol=lf
├─ app/
│  ├─ layout.tsx                  fonts, theme bootstrap, <html data-theme>
│  ├─ tokens.css                  GENERATED — never hand-edit
│  ├─ page.tsx                    landing
│  ├─ signin/   accuracy/
│  ├─ (workspace)/                layout.tsx adds the shared frame; URLs omit this folder
│  │  ├─ dataset/   analyst/   dashboard/   reports/
│  │  ├─ pivot/     sql/       ocr/         sources/   settings/
│  │  └─ ui-review/               component check page; 404 in normal production builds
│  └─ api/
│     ├─ ask/route.ts             the model call
│     └─ import/route.ts          the database relay — the dangerous one
├─ components/                    RENDER ONLY. No SQL, no payloads.
│  ├─ AnswerCard/  AgentTimeline/  EvidenceWell/  ChecksList/
│  ├─ CleanPanel/  PivotGrid/  OcrGrid/  EmptyState/
│  ├─ StarterChips/  StatRow/  EvaluationTable/  WorkspaceFrame/
│  ├─ Landing/  Screen/           page sections · shared screen parts and sample state
│  └─ ui/                         Button · Chip · Table · Segmented
├─ lib/                           ALL LOGIC LIVES HERE
│  ├─ types.ts                    the contracts in §5
│  ├─ tokens.ts                   GENERATED — for Vega specs
│  ├─ theme.ts  nav.ts            theme preference · workspace navigation
│  ├─ account.ts  status.ts       account validation · status glyphs
│  ├─ format.ts  limits.ts        display helpers · daily question cap
│  ├─ sample/  sample-state.ts    labelled board content, replaced as each phase connects real data
│  ├─ landing.ts  results.ts           landing content · the results.json contract the accuracy page renders
│  ├─ bundled.ts                    the dataset a first visit opens, and when to open it
│  ├─ duck/     client (runGuarded) · sql-quote · browser (worker) · session · load · join · arrow · config
│  ├─ store.ts  this browser's IndexedDB: recipes, meanings and pins, by file hash
│  ├─ columns.ts  pivot.ts  dashboard.ts  pins.ts  handoff.ts   column roles · pivot SQL · dashboard plan · pins · page hand-off
│  ├─ clean/    detect · apply (view builder) · recipe
│  ├─ agent/    schema (instructions, wire shapes) · payload · guard · run (the loop) · checks · answer · analysis · meanings · starters · byok
│  ├─ ocr/      worker · deskew · table
│  ├─ sync/     crypto · envelope · store
│  ├─ sources/  wire.ts
│  ├─ server/   code that must never reach the browser: ratelimit · model · results
│  ├─ copy/     claims.test.ts
│  ├─ chart.ts  result shape → Vega-Lite, four-slot cap
│  └─ share.ts  Analysis ⇄ URL fragment
├─ harness/     gold/ (wfp.yaml, data/) · goldset.py · datasets.py · check_gold.py · run.py · score.py · test_scoring.py   (never in the request path)
│               runner/ (the Analyst's loop under Node, started by run.py) · vitest.config.mts · runs/ (gitignored)
├─ public/      datasets/ (+ licence README) · results.json · duckdb/ (copied, gitignored) · duckdb-ext/ (vendored, committed)
├─ supabase/migrations/            tables AND their RLS policies
├─ design/      tokens.json (v3) · README.md (board-to-route map, source precedence)
├─ e2e/         Playwright and axe tests
├─ test/        fixtures/ (data files the tests load) · node-duckdb.ts (real engine for unit tests)
├─ scripts/     tokens.ps1 · copy-duckdb.mjs · check-limiter.mjs · eval.ps1
├─ docs/        the specs, once pasted in
└─ .github/workflows/  ci.yml (every push) · evaluate.yml (by hand until billing is on; opens a PR with results.json)
```

**Five structural rules, because these are the ones that rot quietly:**

1. **`lib/` thinks, `components/` draws.** A component that builds a SQL string or assembles a payload is in the wrong place — that is how the payload test passes while the real request carries rows.
2. **`lib/duck/client.ts` is the only door to the engine.** Everything calls `runGuarded`, and ESLint keeps `@duckdb/duckdb-wasm` inside `lib/duck`. One file to audit instead of twelve.
3. **`app/api/import/route.ts` is the only file allowed to import `pg` or `mysql2`.** Enforce it with an ESLint `no-restricted-imports` rule. A driver anywhere else means credentials are being handled in the browser.
4. **Two generated files** — `app/tokens.css` and `lib/tokens.ts`. Hand-editing either is how the design system and the code drift apart, which has already happened once here.
5. **Every file in `lib/server/` starts with `import "server-only"`,** so importing it from browser code fails the build instead of leaking a secret.

---

## 4. Stack

Next.js 16 · TypeScript `strict: true` · Tailwind 4 (CSS-first, tokens as `@theme` vars) · **DuckDB-WASM 1.32 (engine 1.4.3) in a Web Worker** · Vega-Lite · **Motion** (via `LazyMotion`) for orchestration, plain CSS for hovers and fades · tesseract.js in a second worker · Supabase (auth + sync) · Upstash Redis (rate limits) · zod · Vercel Hobby · Python 3.12 + `uv` for the harness.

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

**Three dependencies must stay lazy** or the performance budget is fiction: DuckDB (on the pages that query), `tesseract.js` (on `/ocr` only — it is the largest dependency here), and `motion`.

**Pick Vega-Lite over Recharts:** the agent proposes a chart spec as data, and a Vega-Lite spec *is* data. Recharts would mean generating JSX.

---

## 5. Core contracts — write these first

```ts
// lib/types.ts
export type Analysis = {
  id: string;
  datasetHash: string;        // sha-256 of the loaded bytes, first 16 hex
  datasetOrigin: 'file' | 'bundled' | 'ocr' | 'db-import';   // provenance, shown in the UI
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
  purpose: 'plan' | 'repair' | 'explain' | 'meanings';   // 'explain' is never sent: decision 6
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

**Everywhere else:** user input never becomes SQL by string building. Supabase and relay queries use parameters. Identifiers that cannot be parameters are checked against an allow-list and then quoted. ESLint keeps `@duckdb/duckdb-wasm` inside `lib/duck`.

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

`ColumnMeta` carries sample values for the profile UI. **The payload builder must not read them.** Run the same assertion over a file table, an OCR-derived table and a relay-imported table.

```ts
// lib/copy/claims.test.ts — rule 6. Walks every .ts/.tsx under app/, components/ and lib/.
const BANNED = [
  { re: /fully private|completely private|entirely private/i, why: 'The question and column names are sent.' },
  { re: /nothing (?:ever )?leaves (?:this|your) (?:device|browser)/i, why: 'A database import does. Scope it to files.' },
  { re: /no data is (?:ever )?(?:sent|uploaded|transmitted)/i, why: 'Column names are data.' },
  { re: /your data (?:never|does not) touch(?:es)? (?:a|our) server/i, why: 'The relay is a server.' },
  { re: /100% (?:local|private|on-device)/i, why: 'Eleven of twelve surfaces, not all.' },
  { re: /end-to-end encrypted/i, why: 'Only synced work is, and only with a passphrase set.' },
  { re: /(?:files|rows|data) stays? on (?:this|your) device/i, why: 'A database import does not. Use the approved claim.' },
];
```

Approved forms: *files you open are read on this device* · *a database import passes through our server, and the page says so* · *your question and the column names are sent when you ask*.

---

## 8. Build order — fourteen phases

Each ends with something demonstrable. **Do not start the next until the acceptance line passes.**

| Phase | Build | Done when |
|---|---|---|
| 0 | Repo, `.gitattributes`, `.gitignore` check, `lib/types.ts`, database-driver lint rule | `npm run build` and `npm test` pass, and the code is on GitHub |
| 1 | DuckDB worker, file load with progress, profile, SQL Lab (all three states) | 1M-row Parquet loads and queries without freezing the tab |
| 2 | Cleaning engine: detectors, view builder, undo, recipe | A defect is detected, fixed, undone, and the recipe replays on reload |
| 3 | `/api/ask` with shared rate limiting, structured output, guard, repair loop, agent timeline, Sent tab | A failed query repairs itself, both steps stay in the record, the limiter holds across concurrent instances |
| 4 | Answer card: five tabs, click-a-figure-to-rows, checks, auto chart, "computed after N fixes" | The payload and phrase tests both pass in CI |
| 5 | Clarify and unanswerable paths, meanings strip, second table + join key | All three outcomes reachable from the chips; a two-table question answers |
| 6 | Dashboard and Pivot Tables | Both render from the loaded file's columns alone; a pivot cell opens its rows |
| 7 | Gold set incl. two-table, `requires_cleaning` and adversarial; dev/test split | 40+ questions with reference SQL, split recorded |
| 8 | Harness, `results.json`, `/accuracy`, scheduled workflow | The page renders a real run and names a missing one |
| 9 | Experiments, one factor at a time, incl. raw vs cleaned | Configuration table with paired effect sizes; the cleaning gap published |
| 10 | Auth, **RLS with its test**, passphrase-encrypted sync, Settings | User B cannot see user A's rows, proven by a test; delete clears both sides |
| 11 | Reports, OCR Center | A report downloads with its Data notes; a hard scan shows its uncertain cells |
| 12 | Data Sources relay, **after its own security review** | The SSRF suite passes; every claim on the receipt is true |
| 13 | Share links with guard + inflate cap, Markdown export, a11y pass, red team | axe clean on all twelve routes in both themes; hostile links and relay requests refused |
| Deploy | Vercel production deploy, with environment variables set | A stranger can open the URL signed out, and the acceptance lines for phases 1, 3, 12 and 13 still pass on the deployed app |
| 14 | Head-to-head (three bands), case study | Wins, ties, losses and the two credits to the reference all reported |

**Progress: phases 0–7 and the frontend stage are done. Phase 8 is built: the missing-run half of its acceptance line passes, and the real run is being resumed over several days of free-tier quota. `docs/BUILD.md` §14 describes the harness as built.** The screens for later phases exist as previews, but no later phase is complete until its acceptance line passes with real behaviour.

**The frontend came first, by the owner's decision.** Until the phases above connect them, screens run no real SQL, model calls or persistence. Sample content stays visibly sample: never present an invented accuracy figure or result as real, and replace every sample figure before deployment.

**Deployment comes after phase 13, by the owner's decision.** Build and verify everything locally until then. Phase 3's limiter check runs two local `next start` instances on different ports against the shared Upstash store.

**Phases 1–9 are the portfolio argument.** 10–12 are where this stops being a browser toy and starts holding other people's credentials. **If time runs short, cut Reports and the relay and ship eleven surfaces honestly** — a missing page is a scope decision, a leaky relay is a breach.

### How phase 0 was set up

Kept for reference; this is already done. Run the prerequisite checks in §4 on a new machine — `node --version` below 20.9 stops you here.

```powershell
npx create-next-app@16.4.3 . --typescript --tailwind --app --eslint --no-src-dir --use-npm --import-alias "@/*" --disable-git --yes
npm i --save-exact next@16.4.6 @duckdb/duckdb-wasm@1.32.0
npm i -D --save-exact eslint-config-next@16.4.6
npm i apache-arrow@^17 zod@^4.6.7 vega vega-lite vega-embed
npm i motion @supabase/supabase-js idb tesseract.js
npm i @upstash/ratelimit @upstash/redis
npm i pg mysql2                      # server only — add the ESLint rule now, not later
npm i -D @types/node@^24 vitest @playwright/test @axe-core/playwright typescript@~5.9 @types/pg
npx playwright install chromium
cd harness; uv init --bare --python 3.12 --name colophon-harness --no-workspace; uv python pin 3.12; uv add duckdb==1.4.3 numpy pyyaml; cd ..
```

Then: `.gitattributes` with `* text=auto eol=lf` (or Windows line endings churn every diff) · **verify `.env*` is in `.gitignore`** before the first commit, don't assume · `lib/types.ts` from §5 · the ESLint `no-restricted-imports` rule for `pg`/`mysql2` · push to a private GitHub repo.
---

## 9. Services and accounts

**No GCP.** An AI Studio key sits on a Google Cloud project behind the scenes, but nothing here touches the GCP console, billing, or Vertex AI. No AWS, no paid database.

| Service | Plan | From | For |
|---|---|---|---|
| GitHub | Free | P0 | Repo + Actions for the scheduled evaluation |
| Vercel | Hobby | Deploy step | Hosting, two route handlers. **Non-commercial only** — a portfolio piece qualifies |
| Google AI Studio | Free, no billing | P3 | The model, behind `MODEL_ID` so a rename is a redeploy |
| Upstash Redis | Free | P3 | The shared rate-limit store |
| Supabase | Free | P10 | Auth + the encrypted sync store |

**Three facts about those tiers that change the build:**

- **Free-tier model requests may be used by the provider to improve its products.** This project prints what it sends, so **the Sent panel must say so** — one line beside the payload, with *add your own key to change that*. Don't leave it to a privacy policy.
- **A free Supabase project pauses after about a week without traffic.** Two mitigations, both required: signed-out must work completely (it is designed that way — keep it that way, an auth check in front of the workspace breaks the 30-second demo), and the weekly evaluation workflow should touch the database to keep it awake.
- **Vercel Hobby stops serving rather than billing overages.** Pair it with a hard spending cap at the model provider: the worst case is an outage, not a bill.

```
MODEL_API_KEY=                     # server only, never NEXT_PUBLIC_
MODEL_ID=
DAILY_SALT=
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=     # public by design; safe ONLY because RLS is on
SUPABASE_SERVICE_ROLE_KEY=         # server only, and ideally never used
RELAY_ALLOW_PRIVATE=false          # must be false in production
NEXT_PUBLIC_DAILY_CAP=25           # display only; the handler keeps its own number
```

**Bring-your-own-key never touches our server.** No key → `/api/ask`, our key, rate-limited. User key → straight from the browser to the provider, in a header, never a query string. The key lives in React state only: never `localStorage`, never a cookie, never synced, never in a share fragment.

### Commands

```powershell
npm run dev            # http://localhost:3000
npm run build          # must pass before any commit touching app/
npm run lint           # includes the driver and DuckDB import boundaries
npm run typecheck      # generates Next's route types first, so it works on a fresh checkout
npm test               # tokens, phrase claims, SQL guard, file loading, account rules; payload and cleaning tests join in their phases
npx playwright test    # e2e + axe, both themes, 1M-row engine proof; builds with COLOPHON_UI_REVIEW=1
npm run check:limiter  # after npm run build: two local servers, one Upstash store, no model quota spent
npm run test:live      # calls the real model, about two requests of quota; never in CI
uv run --project harness python harness/check_gold.py      # validates the gold set and runs every reference query; in CI
uv run --project harness python harness/datasets.py <csv>  # rebuilds the bundled and practice data from WFP's CSV
./scripts/tokens.ps1   # regenerate tokens.css and lib/tokens.ts from design/tokens.json
./scripts/eval.ps1    # once a day: resumes the unfinished test run, or starts one; writes public/results.json when finished
uv run --project harness python harness/run.py --split dev   # asks the real model; never --split test while tuning
uv run --project harness python harness/run.py --resume harness/runs/<run>   # continues a run the quota stopped
uv run --project harness python harness/test_scoring.py   # the comparison rules; in CI
```

Open `/ui-review` under `npm run dev` to see every shared component. Run `npm run build` again after the browser tests before using `npm start`, so that page is hidden.

---

## 10. Open decisions — ask, never pick

1. **Encryption: decided, passphrase.** Synced work is encrypted in the browser with a key derived from a passphrase that is never sent or stored. Email and Google accounts both set one. Without a passphrase, sync stays off: there is no unencrypted fallback. A lost passphrase means the synced work is unrecoverable, including by us, and the UI says so before it is set. **Never ship a third option that sounds like encryption and is not.**
2. **Report formats: open.** PDF + Word + Markdown are all drawn and all appear in the Reports preview; Markdown alone is far less to build.
3. **First visit: decided, preload, built 2026-12-02.** The workspace opens with the bundled WFP dataset loaded, so a visitor can ask at once. The empty boards remain for when a dataset is removed or fails to load. Landing must not load DuckDB or the sample.
4. **Size and row limits: open.** `[SIZE LIMIT]` / `[ROW LIMIT]` stay placeholders until the perf table measures them.
5. **Light-mode twins: open.** Only Landing has a light board. Every built page already works and passes accessibility tests in both themes, so the decision is whether to keep workspace light mode without drawn boards.
6. **The written answer: decided, written in the browser** (2026-11-20). Step 6, Explain, makes no model call. The answer sentence is composed in `lib/` from the result table, the plan and the checks, so rule 3 holds with no exception and the payload test does not change. Never send a result, aggregated or not, to the model to have it explained.

---

## 11. The two dangerous subsystems

Neither has been security-reviewed — the existing review predates both. Built late, and **read `docs/BUILD.md` §18 and §22 before touching either.**

**The Data Sources relay** takes a hostname from the user and connects to it from our server. That is textbook SSRF, and the usual target is our own infrastructure, not the user's database. Ten required controls; the one people get wrong is **validating a hostname and then letting the driver re-resolve it** — that is DNS rebinding. Resolve, validate the address (reject loopback, private, link-local — which covers cloud metadata endpoints), then dial the IP you validated. Never `rejectUnauthorized: false`. Log the shape of a request, never its content. Hold nothing afterwards — the receipt in the UI says "held on our server now: nothing", and that sentence has to be true.

**The sync store** is readable by anyone holding the public anon key unless Row-Level Security is on. **The RLS policy ships in the same migration as the table**, and a test signs in as user B to prove user A's rows are invisible. A policy nobody tested is a policy that might say `using (true)`. The `service_role` key bypasses RLS entirely and must never appear in a client bundle or a `NEXT_PUBLIC_` variable.

**The account screens are ahead of the backend.** `app/signin/AccountForm.tsx` validates in the page and keeps passwords and passphrases only in their form fields. Phase 10 adds real accounts, checks username uniqueness on the server, and derives the encryption key in the browser. Never send, log or store the passphrase.

---

## 12. What we owe the reference product

Colophon is measured against **Nexora** (MIT licensed, audited from source). Two of its decisions were better than ours and were adopted: browser-to-provider key handling, and a CI test that fails the build on absolute privacy claims. The case study credits both by name.

Reading their source to verify our claims is legitimate. Copying their code, copy or design is not — and would defeat the positioning anyway. **The comparison is payload against payload, not adjective against adjective.**
