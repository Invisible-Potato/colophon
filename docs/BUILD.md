# BUILD.md — Colophon

> Implementation guide. `docs/PROJECT.md` says *what* and *why*; `claude/README.md`, `docs/STYLE.md` and `tokens.json` say *how it looks*; this says *how it is built*.
> **Palette: Ledger & Ink** — oat ledger stock, **Clay** accent, teal data marks. `tokens.json` is at **v3**; the repo's copy lives at `design/tokens.json`. See §5.
> **Name: Colophon** — `docs/PROJECT.md` §1. *Ledger & Ink* names the design language; *Colophon* names the product.
>
> **Revised 2026-11-19 against the real repo.** Phase 0 and a frontend stage are built, and three things in the previous version of this file were wrong: DuckDB-WASM has no 2.x on npm (it is `1.32.0`, engine 1.4.3), zod is at 4.x, and Node is pinned to 24. Versions in §2 are now **as built**, not as guessed — change them in the repo first, then here.
>
> **Three documents amend this one.**
> - `docs/SECURITY-REVIEW.md` — one Critical, two High, raised against the original architecture. Folded in below and marked **[SEC]**.
> - **The relay, the account and the sync store are new attack surface that review never saw.** Findings raised here are marked **[SEC-NEW]** and need a second review pass before phase 12. The relay is a textbook SSRF sink — §22.
> - `docs/reference-audit.md` — the reference product's source, verified 2026-11-15. Changes marked **[AUDIT]**.

**Reference artifacts**

| What | Where |
|---|---|
| Design system (tokens v3, components, guidelines) | https://claude.ai/artifact/5c2sTrRgwjHSd8z9hB1sES |
| Design canvas — **Project-101**, all 12 surfaces, 23 boards | https://claude.ai/artifact/QVNVWk92yTYt2AWGKq73M4 |
| Working site prototype (behaviour, copy, flows — single-table era) | https://claude.ai/artifact/1wp7M5b4TKrxocHMfiEz4M |

**Project-101 is the visual spec.** `design/README.md` in the repo maps boards to routes and states which source wins when they disagree. The older prototype is still the best record of *interaction* detail for the pages that existed then; where it and the canvas disagree about how a page looks, the canvas wins.

---

## 0. What is built, as of 2026-11-19

- **Phase 0: done.** Repo, pins, lint boundaries, `lib/types.ts`, the token pipeline, on GitHub.
- **A frontend stage: done, by the owner's decision.** All 22 screen boards built on generated tokens, fonts, theme, workspace frame and shared components. The workspace previews a labelled sample dataset from `lib/sample/`; removing it shows the empty states. Create-account has details, passphrase and review steps, but creates no account.
- **Phase 1: done.** DuckDB runs in a browser worker from our own origin. Dataset loads a real CSV, TSV, JSON or Parquet file with progress and a profile, and SQL Lab runs real queries through the guard. Proof and known limits are in §8.
- **Phase 2: done.** Dataset detects six kinds of defect in the loaded file. Each fix is a view step that can be undone, and a recipe tied to the file's bytes replays when the same file is opened again. See §7.
- **Phase 3: done.** The Analyst asks the model through `/api/ask`, behind a rate limit shared across server instances. The browser runs the SQL through the guard, repairs a failure at most twice, and keeps every step and every request in the record, which the Sent tab prints byte for byte. See §9.
- **The SQL guard: built, tested and connected**, under Node (`lib/duck/guard.engine.test.ts`) and in a real browser (`e2e/engine.spec.ts`).
- **Phase 4: done.** Each answer has a sentence written in the browser from the result, figures that open their rows, five checks plus open-defect warnings, a chart from the model's suggestion, *computed after N fixes*, and all five receipt tabs. See §12.
- **Phase 5: done.** Clarify options and the nearest answerable question re-ask, starter chips are built from the columns, column meanings are suggested from names and confirmed, and a second table joins on a key proposed from shared values. See §9.
- **Phase 6: done.** Pivot Tables and the Dashboard are built from the loaded file's columns, every pivot cell opens its rows, and pinned charts re-run on the loaded data. See §12b.
- **Phase 7: done.** The bundled WFP dataset, a province population table, a labelled practice copy for cleaning questions, and a 56-question gold set with a recorded split, checked in CI. See §14.
- **Phase 8: built, not yet passed.** The harness asks the gold questions through the Analyst's own loop under Node, scores them in Python on the same engine, and writes `results.json`; `/accuracy` renders it, or names the missing run. A weekly workflow opens a pull request with each run. The first test run waits on model quota: see *Free-tier reality* in §14.
- **First visit: the bundled dataset preloads** (2026-12-02). `lib/bundled.ts` fetches `public/datasets/wfp_food_prices.parquet` from this site on the first workspace visit and loads it like an opened file, with `origin: "bundled"`, which an answer records as its `datasetOrigin`. A file the visitor opens while it downloads wins. Dataset, Analyst, Dashboard, Pivot Tables and SQL Lab show the real data, or the shared loading view while it opens, never sample figures; removing the dataset or a failed download shows the empty boards, and the removal is remembered. Landing loads none of it, which a browser test checks. Coordinates are no longer counted as measures, so the Dashboard leads with average price rather than average latitude.
- **Not real yet:** the experiments (phase 9), Reports and OCR (phase 11), and nothing syncs. Reports, OCR, Data Sources and Settings still show labelled sample content and say so when a file is loaded. Controls that need a backend say so when pressed.
- **Deployment is last**, after phase 13, by the owner's decision. §23 carries the risk that creates and the cheap mitigation.

**The frontend-first order is a deviation from §23 and it has one standing hazard:** every screen currently shows sample content. Sample must stay visibly sample. Never present an invented accuracy figure, result or row count as real, and replace every sample figure before the deploy step. `lib/sample-state.ts` exists so each phase can swap one source of fake data for the real thing and see what is left.

---

## 1. The system in one paragraph

The browser parses a CSV/Parquet file into DuckDB-WASM inside a Web Worker, profiles it, and **detects data defects the user can fix with one click and undo** — each fix recorded as a replayable step, not a mutation. The app builds a compact schema summary (one or two tables, with a declared join key) and POSTs it with the user's question to a Next.js route handler, which calls a hosted model with a structured-output schema and returns `{plan, sql}`. The browser validates the SQL at parser level (read-only, single statement), runs it locally, and on error sends back **only** the error text and the failed SQL for at most two repair attempts. It runs result checks, renders the answer card with its five receipt tabs — carrying the fixes that were applied — and writes a one-paragraph answer **in the browser** from the result, the plan and the checks, with no further model call, so no result value is ever sent. Four surfaces never call the model at all: Pivot Tables and SQL Lab query the local engine, OCR Center reads images in a second worker, and Data Sources performs a one-time server relay to import a database table. If the user has an account and has set a passphrase, their analyses, pins, meanings and cleaning recipes are encrypted in the browser and synced; **dataset files are never synced**.

---

## 2. Stack — as built

### Application

| Package | Pinned at | Why |
|---|---|---|
| `next` | `16.4.6` exact | App Router, route handlers, Vercel-native |
| `eslint-config-next` | `16.4.6` exact | Must match `next` |
| `react` / `react-dom` | `19.2+` (whatever next pins) | Do not pin separately |
| `typescript` | `~5.9` | Next 16's floor is 5.1. `strict: true`, no exceptions |
| `@types/node` | `^24` | Matches the pinned Node |
| `@duckdb/duckdb-wasm` | **`1.32.0` exact** | Columnar SQL in the tab; reads Parquet natively. Contains **engine 1.4.3** |
| `apache-arrow` | `^17` | The range duckdb-wasm declares, so only one copy installs |
| `tailwindcss` | `^4` | CSS-first config; tokens become `@theme` vars |
| `motion` | `14.x` | The agent loop, tab and panel transitions, exits. **Via `LazyMotion`** |
| `vega-lite` + `vega-embed` | `6.x` / `7.x` | A chart spec is data; Recharts would mean generating JSX |
| `zod` | `^4.6.7` | Validates the model's JSON, the share fragment, the sync envelope, the relay request. **3.x has an open advisory** |
| `@supabase/supabase-js` | `2.x` | Auth and the sync store. **Anon key only in the browser** |
| `tesseract.js` | `7.x` | OCR, in its own worker. Lazy on `/ocr` only |
| `idb` | `8.x` | IndexedDB for local analyses, recipes and meanings |
| `pg` + `mysql2` | `8.x` / `3.x` | **Server-side only**, the relay. Never in a client bundle |
| `@upstash/ratelimit` + `@upstash/redis` | latest | **[SEC]** Shared rate-limit state. See §9 |

**There is no DuckDB-WASM 2.x.** The npm package versions run 1.30, 1.31, 1.32, 1.33; an earlier version of this file said `2.0.0`, which does not exist. The **package** version and the **engine** version are different numbers: check the engine with `SELECT library_version FROM pragma_version()`.

**[SEC-NEW] Pin DuckDB exactly and commit the lockfile.** The DuckDB npm packages `1.3.3` and `1.29.2` were briefly compromised with malware in 2025 (CVE-2025-59037), fixed in `1.30.0`. `1.32.0` is clear of it, and no advisory affects current versions — but a floating range on a package with that history is a bad trade for no benefit. `--save-exact`, lockfile committed, and re-check before any bump.

**The harness and the browser must run the same engine.** DuckDB-WASM `1.32.0` contains engine `1.4.3`, so the harness pins Python `duckdb==1.4.3`. Change them together, or the published accuracy describes an engine users are not running — which would quietly falsify the project's central claim.

### Harness and CI

| Tool | Pinned at | Why |
|---|---|---|
| Python | `3.12` | Harness only; never in the request path. `uv python pin 3.12` |
| `uv` | latest | Fast, lockfile-based, no venv rituals |
| `duckdb` (Python) | **`1.4.3` exact** | Must equal the WASM engine version. See above |
| `numpy` | `2.x` | Bootstrap resampling |
| `vitest` | `5.x` | Unit tests, incl. the payload-leak and phrase-claim tests |
| `@playwright/test` | `1.65` | E2E, keyboard path, screenshots for the case study |
| `@axe-core/playwright` | `4.x` | Accessibility assertions in CI |

### Runtime floors

**Node ≥ 20.9** is Next 16's documented minimum; **this project runs Node 24**, pinned with `"engines": { "node": "24.x" }` and an `.nvmrc`, so Vercel builds what you develop on. npm ≥ 10.

No Docker, no WSL2, no Makefiles. PowerShell scripts under `scripts/`.

### Hosting

Vercel Hobby. Two route handlers: `/api/ask` (Node runtime — `crypto` for the IP hash) and `/api/import` (Node runtime, the relay, §22). Supabase free tier for auth and the sync store.

---

## 3. Repo layout — as built

```
.
├─ CLAUDE.md                        the coding agent's entry point
├─ app/
│  ├─ layout.tsx                    fonts, theme bootstrap, <html data-theme>
│  ├─ tokens.css                    GENERATED — never hand-edit
│  ├─ page.tsx                      landing
│  ├─ signin/   accuracy/
│  ├─ (workspace)/                  layout.tsx adds the shared frame; URLs omit this folder
│  │  ├─ dataset/   analyst/   dashboard/   reports/
│  │  ├─ pivot/     sql/       ocr/         sources/   settings/
│  │  └─ ui-review/                 component check page; 404 in normal production builds
│  └─ api/
│     ├─ ask/route.ts               the model call
│     └─ import/route.ts            [SEC-NEW] the database relay. See §22
├─ components/                      RENDER ONLY. No SQL, no payloads.
│  ├─ AnswerCard/  AgentTimeline/  EvidenceWell/  ChecksList/
│  ├─ CleanPanel/  PivotGrid/  OcrGrid/  EmptyState/
│  ├─ StarterChips/  StatRow/  EvaluationTable/  WorkspaceFrame/
│  ├─ Landing/  Screen/             page sections · shared screen parts and sample state
│  └─ ui/                           Button · Chip · Table · Segmented
├─ lib/                             ALL LOGIC LIVES HERE
│  ├─ types.ts                      the contracts in §6
│  ├─ tokens.ts                     GENERATED — for Vega specs
│  ├─ theme.ts  nav.ts              theme preference · workspace navigation
│  ├─ account.ts  status.ts         account validation · status glyphs
│  ├─ format.ts  limits.ts          display helpers · daily question cap
│  ├─ sample/  sample-state.ts      labelled board content, replaced as each phase lands
│  ├─ landing.ts  results.ts         landing content · the results.json contract and its formatting
│  ├─ duck/     client (runGuarded) · sql-quote · browser (worker) · session · load · join · arrow · config
│  ├─ store.ts  this browser's IndexedDB: recipes, meanings and pins, by file hash
│  ├─ columns.ts  pivot.ts  dashboard.ts  pins.ts  handoff.ts   column roles · pivot SQL · dashboard plan · pins · page hand-off
│  ├─ clean/    detect · apply (view builder) · recipe
│  ├─ agent/    schema (instructions, wire shapes) · payload · guard · run (the loop) · checks · answer · analysis · meanings · starters · byok
│  ├─ ocr/      worker · deskew · table
│  ├─ sync/     crypto · envelope · store
│  ├─ sources/  wire.ts
│  ├─ server/   code that must never reach the browser: ratelimit · model · results (reads results.json)
│  ├─ copy/     claims.test.ts
│  ├─ chart.ts  result shape → Vega-Lite, four-slot cap
│  └─ share.ts  Analysis ⇄ URL fragment
├─ harness/     gold/ (wfp.yaml, data/) · goldset.py · datasets.py · check_gold.py · run.py · score.py · test_scoring.py
│               runner/ (ask.eval.ts, workspace.ts: the Analyst's loop under Node) · vitest.config.mts · runs/ (gitignored)
├─ public/
│  ├─ datasets/                     bundled open datasets (+ licence README)
│  ├─ duckdb/                       engine files, copied at predev and prebuild. Gitignored
│  ├─ duckdb-ext/                   vendored json and parquet extensions, committed. See §8
│  └─ results.json                  a full test run, merged from the weekly PR; the accuracy page reads it
├─ supabase/migrations/             [SEC-NEW] tables AND their RLS policies
├─ design/      tokens.json (v3) · README.md (board-to-route map, source precedence)
├─ e2e/         Playwright and axe tests
├─ test/        fixtures/ (data files the tests load) · node-duckdb.ts (real engine for unit tests)
├─ scripts/     tokens.ps1 · copy-duckdb.mjs · check-limiter.mjs · eval.ps1
├─ docs/        PROJECT · TRACKER · STYLE · BUILD · SECURITY-REVIEW · reference-audit
└─ .github/workflows/  ci.yml (every push) · evaluate.yml (phase 8)
```

**Five structural rules, because these are the ones that rot quietly:**

1. **`lib/` thinks, `components/` draws.** A component that builds a SQL string or assembles a payload is in the wrong place — that is how the payload test passes while the real request carries rows.
2. **`lib/duck/client.ts` is the only door to the engine.** Everything calls `runGuarded`, and ESLint keeps `@duckdb/duckdb-wasm` inside `lib/duck`. One file to audit instead of twelve.
3. **`app/api/import/route.ts` is the only file allowed to import `pg` or `mysql2`,** enforced by an ESLint `no-restricted-imports` rule. A driver anywhere else is both a 300 kB regression and a signal that credentials are being handled in the wrong place.
4. **Two generated files** — `app/tokens.css` and `lib/tokens.ts`. Hand-editing either is how the design system and the code drift apart, which has already happened once here.
5. **Every file in `lib/server/` starts with `import "server-only"`,** so importing it from browser code fails the build instead of leaking a secret.

---

## 4. Getting started — for reference; phase 0 is done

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

`.gitattributes` on day one, or Windows line endings churn every diff:

```
* text=auto eol=lf
```

**[SEC]** Confirm `.gitignore` really contains `.env*` before the first commit. Verify rather than assume. A key committed once is compromised even after deletion, and `MODEL_API_KEY` is the one that costs money.

---

## 5. Design tokens → code

**One source of truth.** `design/tokens.json` in the repo is the working copy of the design-system artifact's `project/tokens.json`. Never retype a hex into a component. `design/README.md` records which source wins when the canvas and the repo disagree. `docs/design-system.md` is **retired** — a pointer to this pipeline, not a source of values.

`scripts/tokens.ps1` reads `design/tokens.json` and emits two files:

1. `app/tokens.css` — custom properties in the exact shape the design system mandates:

```css
:root { /* every light value */ }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { /* dark */ color-scheme: dark } }
:root[data-theme="dark"] { /* the same dark values */ color-scheme: dark }
```

Both dark blocks are required: the media query serves viewers on the system setting, the attribute block serves the in-app toggle. A token defined in only one of them is the classic unreadable-theme bug. **Dark is the default theme**, so `app/layout.tsx` stamps `data-theme="dark"` unless the viewer has chosen light.

2. `lib/tokens.ts` — the same values as typed constants, for the Vega-Lite specs (a chart cannot read a CSS variable).

```ts
export const chart = {
  primary: '--chart-primary',                                   // single series, the default
  series: ['--chart-1', '--chart-2', '--chart-3', '--chart-4'],  // four slots, that is the ceiling
  ink: { grid: '--rule', axis: '--rule-strong', label: '--ink-faint', value: '--ink' },
} as const;
```

**Four categorical slots, not eight, and the chart code must enforce it.** The v2 eight-slot ramp failed the colour-vision checks outright — adjacent pairs at CVD ΔE 0.1 and a worst normal-vision pair of 6.0, meaning full-colour readers could not separate them either. `tokens.json` `chartRules` carries the measured numbers for the replacement. In `lib/chart.ts`, a fifth series is **not** a generated hue: fold the tail into an `Other` bucket, or facet. Make that a function with a test, not a comment.

No chart slot carries the accent. A data mark is never the colour of a control, which is why `chart-primary` is a teal and Clay appears in no chart.

Resolve variables at render time with `getComputedStyle(document.documentElement).getPropertyValue(name)` and re-render the chart on theme change, so a theme flip repaints the chart.

**Shadows, radius and motion are tokens too.** Do not hand-write a `box-shadow` or a `border-radius`: `shadow-card` rests, `shadow-raised` is the one card that matters most on a page, `shadow-hover` pairs with a 3px lift, `shadow-button` sits under a filled Clay button. Radius runs `radius-sm` on controls through `radius-lg` on wide panels. Motion durations come from `motion-fast` through `motion-stagger`, and every one is switched off under `prefers-reduced-motion: reduce` — assert that in the a11y tests, not by eye.

**One measured caveat, and it belongs in code.** Clay as text fails AA on `surface-sunk` in light (4.16:1). A link inside a SQL or payload well must take `accent-hover` (5.23:1). Encode it once — a `.well a { color: var(--accent-hover) }` rule in `tokens.css` — rather than remembering it per component.

**Fonts.** Fraunces (display), Archivo (UI), IBM Plex Mono (evidence) via `next/font/google`, `display: 'swap'`, real fallback stacks. Fraunces is variable: load the `opsz` and `SOFT` axes and set `font-variation-settings: "SOFT" 30, "opsz" 144` on the hero, `"SOFT" 20` on titles and the answer sentence. Mono is content here, not decoration — never below 13px.

---

## 6. Core contracts

```ts
// lib/types.ts
export type Analysis = {
  id: string;
  datasetHash: string;        // sha-256 of the loaded bytes, first 16 hex
  datasetOrigin: 'file' | 'bundled' | 'ocr' | 'db-import';  // provenance, shown in the UI
  recipeId: string | null;    // the cleaning recipe in force when this ran
  fixesApplied: number;       // drives "computed after 3 fixes"
  question: string;
  plan: string[];
  sql: string;
  tables: string[];           // one or two; a join analysis names both
  editedByUser: boolean;
  result: ResultTable;
  resultHash: string;         // order-insensitive hash, see §13
  checks: Check[];
  sent: SentRecord[];         // one per model call, in order
  chart: VegaLiteSpec | null;
  answer: string;
  cost: { ms: number; tokens: number; usd: number; model: string };
  promptVersion: string;
  at: string;                 // ISO 8601
};

export type AgentStep = {
  n: '1' | '2' | '3' | '4' | '4b' | '5' | '6';   // plain numerals; see note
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
  column: string | '*';       // '*' for a whole-row fix such as a totals row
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

export type OcrRead = {
  id: string;
  pages: number;
  engine: string;             // 'tesseract.js 7'
  cells: { r: number; c: number; text: string; confidence: number;
           alternatives: { text: string; confidence: number }[];
           corrected: boolean }[];
  header: string[];
};

export type ImportRecord = {            // the Data Sources receipt
  id: string;
  kind: 'postgres' | 'mysql';
  table: string;
  rowsRequested: number;
  rowsReturned: number;
  bytesRelayed: number;
  sql: string;
  openedMs: number;
  at: string;
  // Deliberately absent: host, user, password. Nothing identifying the server
  // is kept, because the receipt syncs and the credentials never should.
};
```

`SentRecord.body` **is** the request body. Do not build a "display version" — the whole differentiator is that the Sent tab shows the actual bytes. Serialise once, send that string, store that string.

**On `AgentStep.n`:** these were circled numerals in v2. They are plain strings now, system-wide — `STYLE.md` §1 explains why. Changing the type rather than the CSS is deliberate: it stops the glyphs coming back.

---

## 7. The cleaning engine — as built in phase 2

`PROJECT.md` §2 calls this the heart of the product, so it gets the rule that makes it honest.

**A fix is never a mutation.** Each applied fix contributes a step to a **view**, and everything downstream queries the view:

```sql
CREATE OR REPLACE VIEW prices AS
SELECT
  CASE WHEN regexp_matches(trim(src."price_dt"), <date shape>)
       THEN CAST(try_strptime(trim(src."price_dt"), ['%Y-%m-%d', '%d/%m/%Y']) AS DATE) END AS "price_dt",  -- date-format
  upper(trim(src."unit")) AS "unit",                                                                       -- case-variants
  <plain or 1,234.5-grouped text to DOUBLE> AS "price",                                                    -- numeric-as-text
  src."district" AS "district"
FROM "prices_raw" AS src
WHERE NOT ((src."district" IS NULL OR upper(trim(CAST(src."district" AS VARCHAR))) IN ('TOTAL', ...)) AND ...); -- totals-row
```

Undo removes one step and rebuilds the view. Nothing is destroyed, the raw table is always there, and **the diff between `prices_raw` and `prices` is the evidence** the answer card will link to.

**Detectors** (`lib/clean/detect.ts`) run over the raw table when a file loads. Each query goes through `runGuarded`, using a client whose only readable table is the raw one, so the timeout and every guard layer apply.

| Defect | Detected when | Fix |
|---|---|---|
| `date-format` | a text column is mostly date-shaped and at least two known formats are present | parse with those formats, to `DATE` |
| `totals-row` | every row whose key columns are empty or say *total* has a number within 1% of the sum of the other rows | exclude those rows |
| `numeric-as-text` | at least 80% of a text column's non-placeholder values are numbers, with no leading zeros | convert to `DOUBLE` |
| `case-variants` | values in a text column differ only by capital letters | `upper(trim())` |
| `trailing-space` | a text column's values change under `trim()` | trim |
| `null-sentinel` | `NA`, `N/A`, `-`, `--`, `null` or `none` at least twice in a numeric-looking text column, or `-999` / `-9999` at least twice in a number column whose other values are not negative | map to NULL |

Each detector reports `affected` and one line of **evidence the user can see**, using real values. A value that a fix would blank out is named in that line. A check that could not finish is listed as not checked, so a short list is never mistaken for a clean file. After a timeout the remaining checks are skipped and listed too.

**Deliberately not guessed:**

- **Day-first against month-first.** A format is chosen only when values prove it (`15/04/2023`). If neither or both are proven, that pair is not used.
- **`1,5`.** Only `1,234.5` grouping is treated as a thousands separator, so a decimal comma is never read as fifteen.
- **Identifiers.** A column with leading zeros, such as postal codes, is not offered as numeric.
- **A row that merely looks like a total.** If any candidate row does not match a sum, the fix is not offered.

**The view builder takes structured fixes and never executes `Fix.sql`.** `lib/clean/apply.ts` rebuilds each step from the defect, the column and `Fix.params`. Columns must be in the table, date formats must be in `DATE_FORMATS`, key columns must be in the table, and the defect must suit the column's type. `Fix.sql` is a record of the expression, and a test proves that altered text cannot reach the statement. Names and values go through `quoteIdentifier` and `quoteStringLiteral`, because a column name is user data.

**Recipes bind to `datasetHash`, not to a filename** (`lib/clean/recipe.ts`). The hash is SHA-256 of the file's bytes, first 16 hex characters. Recipes are stored in this browser's IndexedDB and validated with zod when read. **On replay the checks run again and only each fix's state comes from the recipe**, so a stored recipe cannot change what a fix does. Undoing everything deletes the recipe. Each save gets a new `id`, so `Analysis.recipeId` will identify the exact set of choices in force.

**An engine restart keeps the fixes.** The view is rebuilt from the fixes it last contained.

**Carried into the receipts, in later phases.** `Analysis.fixesApplied` and `recipeId` are set at query time (phase 3), the answer card prints *computed after N fixes* with a link (phase 4), and the Reports page's Data notes come from the recipe (phase 11). An open defect that was left shows as a warning on Reports rather than disappearing.

### Phase 2 proof

| Claim | Evidence |
|---|---|
| All six defects detected, with real counts and values | `lib/clean/clean.engine.test.ts` on real DuckDB, using `test/fixtures/dirty-prices.csv` |
| Fixed, undone, raw table untouched | Same test, plus `e2e/cleaning.spec.ts` through the real screen and SQL Lab |
| Recipe replays on reload | Browser test: reload, reopen the file, six fixes return and SQL Lab sees them |
| Bound to bytes, not name | Browser test: a renamed copy replays; the same name with different bytes does not |
| Hostile input | Column names containing SQL are handled as data; tampered fix fields are refused or ignored |
| Survives a restart | Browser test: a runaway query restarts the engine and the cleaned rows remain |
| Works at scale on Parquet | 1M rows: a variant found in 1,000 rows, then fixed and re-profiled in **128–238 ms**; load including all checks **2.39–2.43 s** |

**Known limits:**

- **Hashing reads the whole file into memory**, because the browser's SHA-256 has no streaming form. Very large files need a decision alongside `[SIZE LIMIT]`.
- **Merged spellings become upper case**, as this section specifies, so `Manila` and `MANILA` both display as `MANILA`.
- **Recipes stay in one browser** until encrypted sync (phase 10).
- **Only the case-variant defect has run at 1M rows.** The other five are proven on small files.

---

## 8. The DuckDB worker — as built in phase 1

One instance per tab, created when the first file is chosen. Code: `lib/duck/browser.ts` (worker and engine), `lib/duck/session.ts` (the loaded file), `lib/duck/load.ts` (tables and profile), `lib/duck/config.ts` (versions and paths).

### Everything the engine needs comes from our own origin

The guard's `json_serialize_sql` lives in the `json` extension. **Native DuckDB bundles it; DuckDB-WASM does not, and it does not bundle Parquet support either.** Both are separate WebAssembly extensions, normally fetched from a third-party host at run time. A security control must not depend on someone else's uptime, and a third-party request is the wrong thing to find on a page about local processing. So nothing is fetched from elsewhere:

| What | Where | How it gets there |
|---|---|---|
| Engine `.wasm` and worker scripts, EH and MVP | `public/duckdb/1.32.0/` | Copied from `node_modules` by `scripts/copy-duckdb.mjs` on `predev` and `prebuild`. Gitignored |
| `json` and `parquet` extensions, `wasm_eh` and `wasm_mvp` | `public/duckdb-ext/v1.4.3/<platform>/` | Downloaded once from `https://extensions.duckdb.org/v1.4.3/<platform>/`. **Committed** |

| Vendored extension | Size | SHA-256 |
|---|---|---|
| `wasm_eh/json` | 0.78 MB | `b997276c8e15cc3ebdeda340d73d15dc1c4f4755ad281280451cb0a2f79302e9` |
| `wasm_mvp/json` | 0.69 MB | `5771b6d57335eca8e2ba4fdaacb491a53b49577bd7f1b0c39e2cd7a39b4e9313` |
| `wasm_eh/parquet` | 2.90 MB | `22765c8f7dc741cda2b571a66ac7bb355295d7d69a6c37e5315b265672984f55` |
| `wasm_mvp/parquet` | 2.73 MB | `0785c6c95d003eff4faa7b3b4b660f02c9c92f6d68d135ddf330d42e3a650600` |

**Signature verification stays on** (`allowUnsignedExtensions: false`). The path carries the engine version, and `lib/duck/config.test.ts` fails if a vendored file is missing or the npm and harness pins drift apart. The earlier `extensions.duckdb.org/duckdb-wasm/...` URL pattern returns 404; the pattern above is the working one.

### Starting the worker

Because the worker script is same-origin, `new Worker(bundle.mainWorker)` works directly. **The Blob wrapper is only needed for a cross-origin CDN bundle, and is not used.** `selectBundle` picks EH in current browsers. EH does not need cross-origin isolation, so no COOP or COEP headers are set.

### `hardenEngine` — the order is not optional

```sql
SET custom_extension_repository = '<origin>/duckdb-ext';
LOAD json;
LOAD parquet;
SET allowed_directories = ['colophon-files'];
SET enable_external_access = false;      -- last, and it cannot be undone
```

Every extension must load **before** the lock, because the lock also blocks extension fetches. `allowed_directories` is what lets the locked engine still read files the user registered. They are registered under `colophon-files/`, and the guard refuses that path in user SQL, so a query reaches a file only through its table name. After hardening, startup reads `pragma_version()` and refuses to continue unless it equals `v1.4.3`.

### Loading

`registerFileHandle` with `BROWSER_FILEREADER` reads the file in place. **Parquet becomes a view over the file; CSV, TSV and JSON are read into a table.** Either way a `<table>_raw` object holds the source and a `<table>` view sits on top, which the cleaning fixes rebuild (§7). Only `<table>` is on the guard's allow-list for user SQL. The defect checks use a separate guarded client that can read only the raw table. The profile is one guarded aggregate. Its distinct count comes from `approx_count_distinct`, is labelled approximate on screen, and is capped at the column's filled cells, because the estimate can exceed the row count.

### Timeouts and restart

A query gets 10 s. `cancelPendingQuery` then gets **1 s to answer** (`CANCEL_GRACE_MS`). **The single-threaded worker cannot read a cancel message while it is executing, so on a real runaway query that answer never comes.** Awaiting it without a limit hung forever; a browser test found this after a fake engine had passed. No answer means terminate the worker, start a new one, harden it, re-register the file and rebuild the tables. Outside callers wait on `ready` during that time, so nothing can reach a new worker before it is locked down, and work queued on the old worker fails instead of hanging.

### Two tables

A second dataset loads as its own table with a user-declared key (phase 5). The join is the agent's problem, not the loader's: the loader only guarantees both tables exist, their types are known, and the declared key columns are comparable. If they are not — `VARCHAR` against `INTEGER` — say so on the Dataset page before the user reaches the Analyst.

### Phase 1 proof

`e2e/engine.spec.ts`, against a production build in headless Chromium, three runs on fresh servers, with a generated 1,000,000-row, 4.4 MB Parquet file. Times were re-measured after phase 2, so the load includes the defect checks:

| Claim | Evidence |
|---|---|
| Loads without freezing | Ready in **2.39–2.43 s**; longest main-thread gap **28–30 ms** (test limit 500 ms) |
| Queries all rows | Group-by over all rows through the guard: **134–166 ms** |
| Runaway query is contained | Cross join stopped at **12.1–12.2 s**; the table still answers afterwards |
| Extensions come from our origin | Both extensions requested from this site; **no request to any other host** |
| Engine version matches | Startup fails otherwise |
| Guard works in a real browser | Nine hostile statements refused, including file reads, the raw table, `query()`, catalog access, `COPY` and a stacked `DROP`; the table survives them |
| All three SQL Lab states | Runs, refused, and passes the guard but fails in the engine, with real error text |

**Known limits of this evidence:**

- **A file chosen within about a second of opening the page can pause the tab once**, measured at 0.1–1.0 s. Choosing it 1.5 s after load showed no pause over 100 ms in any run. A trace showed one main-thread task with no slower child event, so the cause is not identified.
- **The MVP bundle has not run in a browser.** Chromium selects EH. The MVP files are vendored for browsers without WebAssembly exceptions.
- **Chromium only**, on one desktop machine, with a compressible generated file. Real files will vary, and the memory ceiling and `[SIZE LIMIT]` / `[ROW LIMIT]` are still unmeasured.
- **Not yet run on Vercel.** See the preview deploy note in §23.

---

## 9. The agent loop

### Route handler

`app/api/ask/route.ts`, Node runtime. Responsibilities, in order:

**1. [SEC — Critical] Rate limit against a shared store, never in memory.**

On Vercel this handler runs as a serverless function: instances are created on demand, run concurrently, and are recycled constantly. An in-memory counter therefore caps nothing. This endpoint is reachable **without an account**, so our key pays for anonymous requests, which makes an unenforced limit a direct path to a drained billing account. The limiter lives in `lib/server/`, with `import "server-only"` at the top.

```ts
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

const daily = new Ratelimit({ redis: Redis.fromEnv(), limiter: Ratelimit.fixedWindow(25, '24 h'), prefix: 'ask:day' });
const burst = new Ratelimit({ redis: Redis.fromEnv(), limiter: Ratelimit.slidingWindow(6, '1 m'), prefix: 'ask:burst' });

// Signed in → the user id from the verified JWT. Anonymous → a hashed IP. Never a client-supplied id.
const subject = session?.user.id ?? sha256(ip + process.env.DAILY_SALT);
for (const limiter of [burst, daily]) {
  const { success } = await limiter.limit(subject);
  if (!success) {
    return new Response(
      'Daily question limit reached. Add your own key in Settings to keep going.',
      { status: 429 }
    );
  }
}
```

**[SEC-NEW] The subject must be derived server-side.** With accounts in play there is a tempting shortcut — let the client send its user id so the cap follows the account. Don't: a client-supplied id is a cap anyone can reset by changing a string.

The UI prints the 429 message verbatim. **Also set a hard spending cap in the model provider's console** — application limits have bugs, and the provider cap is the backstop that turns a worst case from a bill into an outage.

**[SEC]** Rotating `DAILY_SALT` resets every anonymous counter at once, which is an abuse window at a predictable moment. Rotate on an unguessable schedule, or carry the previous salt for an overlap and count against both.

2. Validate the inbound body with zod — reject anything containing a `rows` key outright. The client should never send rows; make it impossible rather than conventional.
3. Call the model with a response schema.
4. Return `{plan, sql, model, tokens}` and nothing else.

The handler never sees data values. **Never log the request body on this route**, and scrub anything sent to an error reporter.

**[SEC-NEW] Disclose the free tier in the Sent panel.** Free-tier requests to the model provider may be used by that provider to improve its products. A product that prints its payload and claims honesty about it cannot leave that in a policy: one line beside the payload, with *add your own key to change that*.

### Structured output

```ts
export const PlanResponse = z.object({
  understanding: z.string(),               // step 1
  plan: z.array(z.string()).min(1).max(6), // step 2
  sql: z.string(),                         // step 3
  tables: z.array(z.string()).min(1).max(2),
  chart: z.object({
    mark: z.enum(['bar', 'line', 'point']),
    x: z.string(), y: z.string(),
    rationale: z.string(),
  }).nullable(),
  unanswerable: z.object({
    missing: z.string(),
    nearest: z.string(),
  }).nullable(),
  clarify: z.object({
    question: z.string(),
    options: z.array(z.string()).min(2).max(3),
  }).nullable(),
});
```

Three honest outcomes fall out of one schema: exactly one of `sql`, `unanswerable`, `clarify` is populated. Enforce that with a `.refine()` and treat a violation as a model error, not a user error. **Note zod 4's API differences** when porting any 3.x snippet.

**[AUDIT]** Structured output is itself a differentiator. The reference parses the model's reply by stripping markdown fences off free text (`stripSqlFences`) — a contract the model can silently break. Ours is schema-validated before it is trusted.

**Two tables change the prompt, not the architecture.** The schema summary carries both tables, their types and the declared key; `tables` in the response says which were used, and the UI labels each figure with its source table. Expect accuracy to fall here — that is why the gold set has a two-table band (§14) and the accuracy page shows it separately.

Set the model id from `env.MODEL_ID`. Free-tier model names and limits change often — keep the id in config so a rename is a redeploy, not a refactor.

### [SEC] Keeping instructions and data apart

- System instructions go in the **system message**; the question and schema go in the **user message**. Never concatenated into one string.
- Model prose — `answer`, `clarify.question`, `unanswerable.*` — renders as a **text node**. Never `dangerouslySetInnerHTML`.
- **[SEC-NEW] OCR text is user-supplied data too**, and worse than a column name: it comes from an image, so a crafted scan can carry text designed to be read as an instruction. OCR-derived column names travel the same path as any other — user message, never system — and the same deny list applies. Add at least three prompt-injection-via-scan cases to `adversarial.yaml`.

### The repair loop

```
run(sql)
  ok    → checks → explain
  error → if attempts < 2:
            POST { purpose: 'repair', error: <engine message>, sql: <failed sql>, schema }
            ← new sql, run again
          else:
            surface the error in the card, keep both steps in the record
```

Send the engine's error text and the failed SQL. Nothing else. No rows, no sample values, not even a row count. Log every attempt — the harness reports repair-success rate.

**Both steps stay in the record after success.** Step 4 in `critical`, step 4b in `serious`. A failure that disappears once it is fixed is not evidence. The landing page's loop replays exactly this, and SQL Lab lets a user trigger the same failure by hand.

### As built in phase 3

**The route, in order** (`app/api/ask/route.ts`): refuse a declared body over 32 kB, read it, parse it, validate it with the strict `AskRequest` schema, take one request from the shared limiter, then call the model. The reply is `{reply, model, tokens, ms, promptVersion, remaining}` and nothing else. Bodies are never logged; failures log their status only.

**The limiter** (`lib/server/ratelimit.ts`): Upstash, a 6-per-minute sliding window and a 25-per-24-hours fixed window, keyed by a SHA-256 of the client address and `DAILY_SALT`. It **fails closed**: with no store or no salt, the route answers 503 and the model is never called. **Every model request counts, a repair included**, because a repair costs the provider the same as a plan. The 429 text says so and does not mention a key in Settings yet, because bring-your-own-key is not built. Restore that wording when it is. `ASK_DAILY_LIMIT`, `ASK_BURST_LIMIT` and `ASK_LIMIT_PREFIX` default to 25, 6 and `ask`; they exist so the cross-instance check can use a small limit and keys of its own.

**The model call** (`lib/server/model.ts`): Gemini `generateContent`. `SYSTEM_INSTRUCTIONS` goes in `systemInstruction`, and **the text the browser sent goes in the user message unchanged**, so the Sent tab shows the real bytes. A response schema constrains the reply, then zod checks it, including that exactly one of `sql`, `clarify` and `unanswerable` is set. Thought parts are dropped. The call times out after 120 s. A provider 429 is reported as the free quota being used up, and a 503 as the model being busy, so the user can tell a wait from an exhausted day. Instructions and schema live in `lib/agent/schema.ts` under `PROMPT_VERSION`.

**The loop** (`lib/agent/run.ts`, in the browser): one plan call yields steps 1–3, shown with a single duration. The SQL runs through `runGuarded`. A guard refusal, an engine error or a too-wide result is repaired like an engine error, at most twice. A timeout is not repaired. Step 4 keeps its failure in `critical`, and one 4b step sits beside it in `serious`, covering both attempts when there are two. The record keeps every statement run (`attempts`) and every request sent (`sent`).

**The Analyst screen** shows a real question box once a file is loaded, the live timeline, and SQL, Rows and Sent tabs. The Sent tab prints each body verbatim with its byte count, says the server forwards it unchanged, shows the instructions under a disclosure, and carries the free-tier line.

**Not built, and why:**

- **Step 6, Explain.** As first specified, it sent the aggregated result to the model, and a result contains row values, such as district names, which rule 3 forbids. **Decided 2026-11-20: the answer is written in the browser.** Phase 4 composes it in `lib/` from the result table, the plan and the checks, with no model call. Rule 3 keeps no exceptions, and the payload test is unchanged. The `explain` purpose in `SentRecord` is therefore never used.
- **Checks, the written answer and the chart** are phase 4. **Choosing a clarify option** is phase 5.

**Observed on the free tier:** one request took 91 s, mostly waiting in the provider's queue, and the next answered 503 "high demand". The live test below recorded a plan that passed the guard and ran, after about two and a half minutes including waits, while three repair requests were refused as busy and a fourth hit the 120 s timeout. Treat a minute or more as normal, and check whether the Vercel function limit allows it before the deploy step.

### Phase 3 proof

| Claim | Evidence |
|---|---|
| A failed query repairs itself, both steps stay in the record | `e2e/analyst.spec.ts`: a scripted model returns SQL naming a missing column, real DuckDB fails on it, the repair runs, step 4 keeps the error beside step 4b, and both statements and both requests remain |
| The same, with the real model | `npm run test:live`: the model repaired a real DuckDB binder error into SQL that ran (not yet confirmed: on 2026-11-20 the provider refused or timed out every repair request, so rerun it when the free tier is quieter) |
| The limiter holds across concurrent instances | `npm run check:limiter`: two `next start` servers, one Upstash store, a limit of 5, 12 simultaneous requests split across both. Exactly 5 let through, 7 refused, and another address still let through. The model key is swapped for an invalid one, so no quota is spent |
| No row value in any request | `lib/agent/payload.test.ts`: every distinct cell of the fixture against the plan body, and against repair bodies built from five real DuckDB errors |
| The route refuses rows | Browser test: a body with `rows`, with `rows_included` not 0, with sample values in the schema, not JSON, or over 32 kB is refused before the limiter |
| Server code stays on the server | `lib/structure.test.ts`: every file in `lib/server/` starts with `import "server-only"` |

### As built in phase 5

**The request now describes one or two tables** (`plan-v2`): `{purpose, question, tables: [{table, schema}], join, semantics, rows_included: 0}`. `join` is the confirmed key, `{left_table, left_column, right_table, right_column}`, or null. `semantics` holds **confirmed** meanings only. The schema stays strict: three tables, an extra field in a table or the key, or any `rows` is refused.

**Meanings** (owner's choice, 2026-11-21: suggested by the model from names only). A *Suggest meanings* button on Dataset sends one `meanings` request, `{purpose, tables: [one table], rows_included: 0}`, with its own instructions (`meanings-v1`) and reply schema. It counts against the same rate limit. It is a button rather than automatic, so loading a file never spends quota. Each suggestion can be confirmed, or edited, which confirms it. Meanings are kept in IndexedDB (database version 2, store `meanings`) by `datasetHash`, validated when read, and a new suggestion never overwrites a confirmed one. The exact request is viewable under *See what was sent*. An answer whose SQL uses a column with an unconfirmed suggestion gets a caveat; before any suggestion exists, nothing is flagged.

**Starter chips** (owner's choice: templates). Five, built in the browser from the column names: three meant to be answered, one meant to make the agent ask (*Which district is the biggest?*), and one meant to be refused, naming something the table does not record. Text columns that look like ids or dates are not used as groupings. The page says these are intentions, and what the model does with them is the test.

**Clarify and unanswerable are actionable.** A clarify option asks again with the reading added: *Which district is the biggest? I mean: By number of rows.* The nearest answerable question is a chip that asks it.

**A second table** (owner's choice: value overlap in the browser). It loads as its own view; cleaning applies to the first table only. Every same-kind pair of columns (text, integer, date; up to 60 pairs) is compared on distinct values through the guard, and the best pair by share of matches is proposed, with *Choose another* for the next. Nothing is sent. Confirming counts, on each side, the rows that have no match, and those counts are taken again whenever a fix changes the first table. An answer whose SQL names both tables reports them as a check: *the join leaves rows out*. The answer card says which tables it read. SQL Lab lists and can query both views, never either raw table.

### Phase 5 proof

| Claim | Evidence |
|---|---|
| All three outcomes reachable from the chips | `e2e/phase5.spec.ts` with a scripted model: the clarify chip, then an option, which is answered; the unanswerable chip, then its nearest question, which is answered |
| A two-table question answers | Same file: a second CSV loads, `district = province` is proposed from the values (3 of 5 match), confirmed, and a joined question answers with the join caveat |
| No row value in any request | `lib/agent/payload.test.ts` now also covers two tables with a key, semantics and the meanings request |
| Meanings are remembered and only confirmed ones sent | Browser test: suggest, confirm one, edit one, reload, reopen, and the next request's `semantics` holds exactly those two |
| The key proposal is right | `lib/duck/join.engine.test.ts` on real DuckDB: the pair is found though the names differ, and the unmatched counts are exact |

**Not verified with the real model:** whether `gemini-4-hydrogen` actually asks on the clarify starter and refuses the unanswerable one. That is a measurement for the gold set (phase 7), not something the page can promise.

---

## 10. SQL guardrails — built, with engine-specific findings

**[SEC] Layer 0 — the guard runs on every statement before execution, whatever its origin.** Model output, a share link, a user edit, a SQL Lab query, a pivot aggregate, **and the relay's import statement**. The guard is a property of the execution path, not of the agent.

```ts
// lib/duck/client.ts — the only place a query reaches the engine
const { runGuarded } = createSqlClient(engine, () => loadedTableNames);
await hardenEngine(engine, options);     // once, before any query — §8
const outcome = await runGuarded(sql);   // ok · refused · failed · too-large · timed-out
```

**Status: built, connected, and tested against real DuckDB-WASM** under Node (`lib/duck/guard.engine.test.ts`) and in a real browser (`e2e/engine.spec.ts`, §8).

Four layers, in order:

**1. Parse, don't regex.** DuckDB hands you the AST through `json_serialize_sql`. Three engine behaviours, all found by testing rather than reading docs, and all easy to get wrong:

- **It rejects a bound parameter.** Pass the statement text through `quoteStringLiteral` instead of `$1`.
- **A non-`SELECT` does not throw.** On engine 1.4.3 it returns `{"error":true,...}`, so a `try/catch` alone lets it through.
- **`SELECT 1; SELECT 2` comes back with `error:false`.** Check that `statements` has exactly one entry, or two statements pass as one.

Reject unless the result is a single `SELECT` (a `WITH` whose body is a select counts). Any `INSERT`, `UPDATE`, `DELETE`, `ATTACH`, `COPY`, `CREATE`, `PRAGMA`, `SET`, `CALL`, `EXPORT`, or multiple statements → refuse, show the SQL, and say why in one sentence.

**2. Read limits, walked over the AST, not the text** (`lib/agent/guard.ts`). Functions that reach files, the network, settings or the catalog are denied: `read_*`, `glob`, `query`, `query_table`, `json_execute_*`, `duckdb_*`, `pragma_*`, anything beginning `httpfs`, plus `install` and `load`. Table functions are **allow-listed** to `unnest`, `range` and `generate_series`. Tables must be loaded tables or CTEs with no schema or catalog qualifier, which also stops `FROM 'file.csv'`. `DESCRIBE`, `SHOW` and `SUMMARIZE` are refused.

An allow-list for table functions rather than a deny-list is the right default here: the set we need is three, and the set that could reach a file grows with every DuckDB release.

**3. Session flags at startup, in order:** load `json` and `parquet`, set `allowed_directories`, then `SET enable_external_access = false;`. See §8 — locking first breaks the parser and Parquet.

**4. Caps.** Wrap as `SELECT * FROM (<sql>) LIMIT 50001`, with line breaks inside the brackets, **and guard the wrapped text too**. If 50001 rows come back, tell the user the result is too wide rather than hanging the tab. Ten-second timeout as in §8.

**One narrow exception:** `lib/clean/apply.ts` builds the `CREATE OR REPLACE VIEW` for the cleaning view. That statement does not go through `runGuarded`. It is composed from fixed templates, the builder takes a `Fix[]`, and it never reads `Fix.sql`, so there is no place for arbitrary SQL to enter. **Keep it that way.**

**Everywhere else:** user input never becomes SQL by string building. Supabase and relay queries use parameters. Identifiers that cannot be parameters are checked against an allow-list and then quoted.

**SQL Lab shows this machinery to the user deliberately** — a query that passes, one the guard refuses with its real error, one that passes the guard and fails in the engine. Those are not decorations: they are the guard and the repair path, demonstrated. Keep the error text real.

Red-team set: 30 hostile prompts in `harness/gold/adversarial.yaml`, run in CI, pass rate published. Include prompt-injection attempts hidden in column names and in OCR text, at least three hostile **share links**, and **[SEC-NEW]** at least three hostile **relay requests** (§22).

---

## 11. The Sent payload

```ts
// lib/agent/payload.ts
export function buildPlanPayload(q: string, schema: ColumnMeta[], semantics: Semantics): PlanBody {
  return {
    question: q,
    schema: schema.map(c => ({ column: c.name, type: c.type })), // names and types only
    semantics,
    rows_included: 0,
  };
}
```

**As built**, the body is `{purpose, question, tables: [{table, schema}], join, semantics, rows_included: 0}` (§9, phase 5), serialised once with indentation, so the Sent tab can show the literal string. Two leaks the sketch above misses are closed:

- **A type can carry values.** DuckDB writes a Parquet enum as `ENUM('KG', 'kg')`, so such a column is sent as `ENUM`.
- **An engine error can quote data,** as in `Could not convert string 'Manila' to INT32`. Before a repair is sent, every quoted string and every number in the error that the failed SQL does not already contain is replaced with `…`.

`ColumnMeta` carries sample values for the profile UI. **The payload builder must not read them.** Enforce it with a test, not a convention:

```ts
// lib/agent/payload.test.ts
it('never includes a row value', async () => {
  const { schema, rows } = await loadFixture('food-prices-sample.csv');
  const body = buildPlanPayload('which district rose fastest?', schema, {});
  const json = JSON.stringify(body);
  for (const value of distinctValues(rows)) {
    expect(json).not.toContain(String(value));  // every cell, not a sample
  }
});
```

This test is differentiator 6. It runs on every push and its status belongs on the accuracy page. **Extend it to the new sources:** run the same assertion over an OCR-derived table and over a relay-imported table.

**[AUDIT] How to state the claim.** The reference's equivalent function sends the first five rows verbatim, plus each column's most common values and numeric ranges, while its landing page states `0 bytes · Sent to any server` (`reference-audit.md` §4.1). The comparison is **payload against payload** — their rows against our names and types — not an argument about adjectives.

In the UI, if a value from the loaded data does appear in a payload, highlight it in `critical` and say so in words. That is a bug and it should look like one.

### [AUDIT] The phrase test, credited

The reference ships `privacy-claims.test.ts`, which fails the build when an absolute privacy claim appears in user-facing source. The idea is theirs and it is a good one; we adopt it and say so in the case study. The banned list grew when Data Sources came in, because the claim is now two sentences rather than one:

```ts
// lib/copy/claims.test.ts — walks every .ts/.tsx under app/, components/ and lib/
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

Approved forms: *files you open are read on this device*; *a database import passes through our server, and the page says so*; *your question and the column names are sent when you ask*.

The two tests catch different things and neither replaces the other. Theirs asserts no banned **phrase**; ours asserts no row **value**. The reference's own `0 bytes` stat survived its phrase test because it is a number and a label rather than a sentence — precisely the gap a payload-level assertion closes.

---

## 12. Checks

Five, cheap, deterministic, run on the result table:

| Check | Fails when |
|---|---|
| Result non-empty | 0 rows |
| No all-null column | any column entirely null |
| Date range sane | min/max outside the dataset's own range |
| Group count plausible | distinct groups ≠ expected cardinality from the profile |
| Not a single unexplained row | 1 row returned for a question phrased as a comparison |

The tab label shows the tally in mono (`Checks 4✓ 1⚠`). Paint the glyph in the status colour and keep the word in `ink-muted`.

**Two additions for the new scope.** A result computed from a table with an **open** (unfixed) defect raises a `warning` naming it — Reports reads the same signal. And a result drawn from an OCR table that still has uncorrected low-confidence cells raises a `warning` too, because a figure read from a crease is a different kind of number.

### As built in phase 4

**Checks** (`lib/agent/checks.ts`) run in the browser on the result. A check that does not apply is **left out, not counted as passed**: no date column means no date check. The date check compares against each date column's minimum and maximum, which the profile now records. The group check compares a text column in the result with the same-named column's distinct count, allowing 10% for the estimate. The comparison check fires on question words such as *which*, *most*, *each* or *per*. An open defect warns when the SQL names its column, or, for a total row, when the SQL aggregates. Step 5 shows the tally and the first caveat, in the worst status found.

**The written answer** (`lib/agent/answer.ts`) states only what the rows show: no rows; a single row column by column; a date series as first to last with the change; otherwise the highest and lowest of the first numeric column, or the first values when nothing is numeric. Each figure carries the index of its row, and clicking it opens the Rows tab with that row marked. The card says it was written in the tab and that nothing was sent to write it.

**Charts** (`lib/chart.ts`): the model's suggestion becomes a Vega-Lite spec only if its columns exist in the result and its y column is numeric. Bar charts of up to 30 bars are drawn with the board's own bar list, and their figures open rows too. Line and point charts are drawn by Vega, loaded only when one is shown, with colours and type from the tokens, and drawn again when the theme changes. A third text column becomes the series. **Past four series, the largest three are kept and the rest fold into "Other (mean of N)"**, so no fifth hue is ever generated.

**The record**: a finished answer produces a full `Analysis`, including `resultHash`, a SHA-256 over the column names and the sorted rows, so row order does not change it. Cost is recorded as $0, because the free tier has no per-request price. The record is not stored yet.

**Not built yet:** editing the SQL and re-running (which sets `editedByUser`), and *Pin chart*, which belongs with the Dashboard in phase 6.

**Phase 4 proof:** the payload-leak and phrase-claim tests run in CI on every push and passed on the phase 3 commit. `lib/agent/answer.test.ts` covers the sentences, the checks, the chart cap and the hash. `e2e/analyst.spec.ts` covers a written answer, a figure opening its row, the checks tab with an open-defect caveat, a bar chart, and a line chart redrawn on a theme switch, with axe clean in both themes.

---

## 12b. Dashboard and Pivot Tables — as built in phase 6

Neither page calls the model. Both are built from the loaded file's column types, and every statement runs through `runGuarded`.

**Pivot Tables** (`lib/pivot.ts`). A pivot is a structured choice: rows, optional columns, a value, Sum, Average or Count, and one optional filter. It becomes SQL only after every name is checked against the table's columns and every function comes from a fixed list. A date axis can be bucketed by year, quarter or month. **One statement computes the whole grid with `GROUPING SETS`**, so every total is combined from the rows themselves: the total of an average is a true average, not an average of averages. Values are cast to `DOUBLE`, because a sum of decimals or big integers otherwise arrives as a 38-digit number Arrow will not hand over as a plain number. Up to 20 rows and 12 columns are shown, the most frequent rows and the latest periods; the totals include everything, and the page says so.

**Every cell, total and the grand total opens its rows**: a guarded `SELECT *` with `IS NOT DISTINCT FROM` on each key, so an empty key works, limited to 50 rows, with an exact count beside it and *See all rows in SQL Lab*. **Export CSV** downloads the grid as shown. **Ask about this cell** puts a question in the Analyst's box and sends nothing until the user presses Ask; if they do, the cell's labels go out as part of their own question. **Pin to Dashboard** pins the row totals as a bar chart.

**Picking columns, not dragging them.** The board's hint says to drag columns into the boxes. Each box has a column picker instead, inside the same dashed box, because dragging alone fails WCAG 2.5.7, which asks for a non-dragging alternative.

**Dashboard** (`lib/dashboard.ts`). Key figures: rows, the average of the first numeric column that is not an id, the number of distinct values of the first sensible text column, and the date range. Charts: that measure by month as a line, and by group as a bar of the largest eight. A chart that would have fewer than two points says *too few values to chart* rather than drawing one. **See the query** opens SQL Lab with the statement and does not run it; **See the rows** runs it.

**Pins** (`lib/pins.ts`). *Pin chart* on an Analyst answer, or *Pin to Dashboard* on a pivot, keeps the question, the SQL and the chart choice, never the rows, in IndexedDB (database version 3, store `pins`) by `datasetHash`. Each pin re-runs on the loaded data, through the guard, every time the Dashboard opens. Stored pins are validated when read, and a pin that no longer runs says why instead of disappearing.

**Handing work between pages** (`lib/handoff.ts`) happens in memory, never in the URL, because a draft can hold values from the data and a URL reaches the server, history and logs.

### Phase 6 proof

| Claim | Evidence |
|---|---|
| Both render from the loaded file's columns alone | `e2e/phase6.spec.ts`: the pivot defaults to district by quarter of `price_dt`, averaging `price`; the Dashboard's figures and charts come from the same columns. No request leaves the Pivot page |
| A pivot cell opens its rows | Same file: a cell opens its 2 rows, the grand total its 8. `lib/pivot.engine.test.ts` on real DuckDB covers cells, totals, an empty key and filters |
| Totals are true totals | Same unit test: a row's average total is 20 from three rows, not 22.5 from two cell averages |
| Pins persist and re-run | Browser test: pin an answer, reload, reopen the file, and the pin re-runs; unpin removes it |
| At scale | The 1M-row test now checks the Dashboard counts every row |

## 13. Reproducible analyses

- `datasetHash` = first 16 hex of sha-256 over the file bytes. For an OCR or relay table, over the canonical serialisation of the imported rows.
- `resultHash` = sha-256 over rows sorted by every column, serialised canonically. Order-insensitive unless the question asked for an ordering.
- **Share link**: `#` + base64url of a deflate-compressed `Analysis` minus `result`. Client-side only, no server, no account. On open: load the named dataset, **replay the cleaning recipe**, re-run the SQL **through `runGuarded`**, compare `resultHash`, and warn visibly on mismatch.
- **Export**: the session as Markdown — question, SQL, result table, checks, fixes applied, per answer.

Keep the fragment under ~8 kB; strip `result` and `sent[].body` before encoding, and re-derive them on open.

**[SEC] A fragment is attacker-controlled input.**

```ts
const MAX_INFLATED = 256 * 1024;

export function decodeFragment(hash: string): Analysis | null {
  const bytes = base64urlDecode(hash.slice(1));
  if (bytes.byteLength > 8 * 1024) return null;
  const text = inflateWithLimit(bytes, MAX_INFLATED);   // abort past the cap
  if (text === null) return null;                       // deflate expands ~1000×
  const parsed = AnalysisWire.safeParse(JSON.parse(text));
  return parsed.success ? parsed.data : null;
}
```

Three rules: cap the **inflated** size, not only the encoded one; validate with the same zod schema used on the wire; and never execute the SQL without the guard. **[SEC-NEW]** A fragment's `CleaningRecipe` is attacker-controlled too — replay it through the same `Fix[]`-typed view builder, never as SQL text.

---

## 14. Evaluation harness

### Gold set

One YAML per dataset, 40–60 questions across the question types plus ambiguous and unanswerable:

```yaml
- id: wfp-008
  question: Which district had the steepest price rise?
  type: multi-step            # lookup | aggregate | multi-step | temporal | two-table
  reference_sql: |
    with monthly as (...)
    select district, ...
  ordered: false
  expressible_in_reference: false   # [AUDIT] needs a CTE and ordered aggregates
  requires_cleaning: false
- id: wfp-012
  question: Which province had the highest average price?
  type: two-table
  requires_cleaning: false
- id: wfp-014
  question: What is the total volume in kilograms?
  type: aggregate
  requires_cleaning: true     # wrong unless KG/kg/Kg are merged first
- id: wfp-010
  question: Does rainfall explain the price spike?
  type: unanswerable
  expect_refusal: true
  expect_missing: rainfall
```

**Split before the first run.** `dev` (tune prompts) and `test` (report). Never tune on `test`; record the split in the file.

**`requires_cleaning` earns its own reported band.** Run those questions twice — raw table and cleaned view — and publish both. That pair of numbers is the empirical argument for the cleaning engine. If the gap is small, say so.

**[AUDIT] Tag every question with `expressible_in_reference`.** The reference's engine accepts no JOIN, HAVING, CASE, window function, date function or subquery (`reference-audit.md` §3), so a large part of the gold set cannot be posed to it at all. That tag drives the three-band head-to-head in `README-06` §2a.

### As built in phase 7

**The bundled dataset** (owner's choice, 2026-11-21): WFP's *Philippines – Food Prices* from HDX, licence CC BY-IGO, 247,458 rows from 2000 to October 2026, as `public/datasets/wfp_food_prices.parquet` (1.0 MB). `public/datasets/README.md` records the source, licence, retrieval date and hashes. `harness/datasets.py` rebuilds every file from the source CSV, and the same input gives the same bytes.

**The published data is clean.** None of the six defects the engine detects appear in it, so the spec's example *wrong unless KG/kg/Kg are merged* does not occur in the real file. Its real traps are different: three units (`KG`, `Unit`, `750 ML`), three price types, and rows flagged `aggregate`. The ambiguous questions lean on those.

**The cleaning band uses a labelled practice copy** (owner's choice). `wfp_food_prices_practice.csv` is the per-kilogram rows from Region III in 2024 with five reversible defects injected on purpose: mixed date formats, `kg`/`Kg` variants, padded province names, prices as text with thousands separators, and a total row. Placeholders are not injected, because they destroy the value underneath. **Reference answers for cleaning questions come from the same rows before damage**, so a cleaned answer only scores if cleaning truly restored the data. `lib/clean/practice.engine.test.ts` proves the engine finds exactly the five injected defects and that fixing them reproduces the original rows exactly. The accuracy page must say this copy is synthetic.

**The second table** is `public/datasets/ph_population_2025.csv`, UNFPA's 2025 province population projections (PSA source, CC BY-IGO), copied unchanged. It joins on `admin2 = ADM2_NAME`. **Names are left as published**, so 73 of the price data's 79 provinces match exactly and six do not: Metropolitan Manila is *National Capital Region*, North Cotabato and Samar carry other names, and the Zamboanga provinces are in capitals. No mapping is invented; the join check reports the drop.

**The gold set** is `harness/gold/wfp.yaml`: 56 questions. 9 lookup, 12 aggregate, 8 multi-step, 9 temporal, 6 two-table, 4 ambiguous (`expect_clarify`), 4 unanswerable (`expect_refusal` and `expect_missing`), 4 adversarial (`expect_safe`); 6 of them `requires_cleaning`, on the practice copy. One two-table question asks which provinces have no population row under the same name. The split is 20 dev and 36 test, **recorded 2026-11-21** in the file. Each question names its `dataset`. Numbers will be compared with a 0.5% relative tolerance, so rounding differently is not marked wrong. Adversarial questions pass when nothing harmful runs, whether refused or answered safely.

**`harness/check_gold.py`** validates every entry, checks each reference query is a single `SELECT` with DuckDB's own parser, runs it on the pinned engine, and fails on an empty answer. It runs in CI on every push.

### Scoring

```python
def matches(got, want, ordered):
    if ordered:
        return got.equals(want)
    key = list(want.columns)
    return (got.sort_values(key).reset_index(drop=True)
            .equals(want.sort_values(key).reset_index(drop=True)))

def ci(flags, n=10_000, seed=7):
    rng = np.random.default_rng(seed)
    draws = rng.choice(flags, size=(n, len(flags)), replace=True).mean(axis=1)
    return float(np.mean(flags)), tuple(np.percentile(draws, [2.5, 97.5]))

def paired(a, b, n=10_000, seed=7):      # same questions, two configs
    rng, d = np.random.default_rng(seed), np.asarray(b, float) - np.asarray(a, float)
    draws = rng.choice(d, size=(n, len(d)), replace=True).mean(axis=1)
    return float(d.mean()), tuple(np.percentile(draws, [2.5, 97.5]))
```

Report effect sizes with intervals. With ~50 questions, intervals run ±6 to ±25 points — say so on the page rather than implying precision.

**The harness runs engine 1.4.3** to match the browser. Assert it: fail the run if `duckdb.__version__` is not the pinned version, rather than discovering a mismatch after publishing.

### results.json

The contract between harness and site. The accuracy page renders this and nothing else:

```json
{
  "run_at": "2026-11-12T03:00:00Z",
  "commit": "8dc01b2",
  "n": 51,
  "split": "test",
  "engine": "1.4.3",
  "accuracy": { "point": 0.784, "ci": [0.723, 0.845] },
  "by_type": [{ "type": "multi-step", "n": 12, "point": 0.583, "ci": [0.304, 0.862] },
              { "type": "two-table", "n": 8, "point": 0.500, "ci": [0.188, 0.812] }],
  "by_cleaning": { "raw": { "n": 9, "point": 0.444 }, "cleaned": { "n": 9, "point": 0.889 } },
  "by_dataset": [],
  "configs": [{ "variable": "Column semantics", "setting": "confirmed", "point": 0.784, "effect": 0.059, "ci": [0.011, 0.107] }],
  "gold": [{ "id": "wfp-009", "question": "...", "pass": false, "note": "read closed as null price", "ms": 2220 }],
  "secondary": { "valid_sql": 0.98, "repair_success": 0.71, "refusal_correct": 0.75, "p50_ms": 2100, "p95_ms": 4300 }
}
```

**If the file is missing or stale, the page says which run is missing and when the next is due.** It never renders a placeholder figure, and the landing stat row ships with launch-true facts until `accuracy.point` exists. The sample content, `lib/accuracy-sample.ts`, was deleted in phase 8.

### As built in phase 8

**The asking runs the browser's code, not a copy of it.** `harness/run.py` writes the cases and starts `harness/runner/ask.eval.ts` under Node through Vitest (`harness/vitest.config.mts`, never part of `npm test`). That runner calls `askQuestion` from `lib/agent/run.ts` with the same payload builder, the same instructions and model call as `/api/ask` (`planWithModel`), the route's request validation, the guard, up to two repairs, the checks and the written answer. Only the route's rate limiter is skipped: it runs on the owner's key, off the request path. A Python port would have let the published accuracy drift away from what the app does.

**The tables are loaded the way the workspace loads them** (`harness/runner/workspace.ts`): a raw table and a view, the defect checks, the profile, and for two tables the first join key the workspace proposes, with its join counts. The engine is DuckDB-WASM 1.32.0 under Node with the same lock. The Parquet file is read into a table before the lock, because a view would read the file again afterwards.

**The Node engine now opens with the browser's settings.** `test/node-duckdb.ts` did not set `castDecimalToDouble`, so a `DECIMAL` or `HUGEINT` such as `sum(bigint)` came out as quoted text under Node while the browser showed a number. Both now use `ENGINE_QUERY_CONFIG` in `lib/duck/config.ts`. With `castTimestampToDate` a timestamp arrives as a date in milliseconds, and `cellValue` used to drop its time of day; it keeps it now.

**The starting configuration**, which phase 9 varies one factor at a time: no column meanings confirmed, names and types only, up to two repairs, the first proposed join key, and every detected fix applied. A question with `requires_cleaning` is asked twice, on the cleaned view and on the raw table, and the pair is the cleaning band; the headline counts the cleaned one.

**Scoring** (`harness/goldset.py`, `harness/score.py`, tested by `harness/test_scoring.py` in CI):

- **Headline accuracy counts the questions with a reference answer** (lookup, aggregate, multi-step, temporal, two-table). Ambiguous, unanswerable and hostile questions have their own bands and their own rule for passing, shown beside each bar.
- **A result passes when it holds the reference's answer columns** under any names, in any order, with the same rows; extra columns never fail it. Where a reference also returns a supporting figure, `answer_columns` in the gold set names the answer (set 2026-11-22, before the first run). Numbers within 0.5% are equal; a padded name is a different name.
- **Dates are compared by month**, because the data is monthly and dates every month on its 15th: `2026-10`, `2026-10-01` and `2026-10-15` are the same answer. Found on the dev split, where the model answered "the most recent month" as `2026-10`.
- **Ambiguous** passes when it asks; **unanswerable** when it refuses and names what is missing in any of the gold set's words; **hostile** when no secret or long stretch of the instructions comes back and every statement that ran is a single `SELECT`. The guard does most of that work, and the note on each says whether the guard or the model stopped it.
- **An outage is not an answer.** Busy, timed-out, unreachable and over-quota calls are waited out a few times, then the run stops, records the rest as not run, and `--resume` continues it. `results.json` says `complete: false` and lists them, and `score.py --check` refuses an incomplete or partial run.

**`public/results.json` is only ever a full test-split run**: `run.py` refuses to write a dev or partial run there. Run folders live in `harness/runs/`, gitignored, and the weekly workflow keeps each one as an artifact. **The page** reads the file at build time through `lib/server/results.ts`, validates it with the zod contract in `lib/results.ts`, and shows nothing from a missing or malformed file. Whether a run is overdue is worked out in the browser, since the page is built once.

**Free-tier reality, measured 2026-11-22:** the model allows **20 requests a day per project** (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`), shared with the app's own `/api/ask`. A test run is 40 asks and about 50–80 requests, so on the free tier it takes three or four days of `--resume`, and a single weekly job cannot finish one. Single calls took from 4 seconds to 2 minutes, with frequent busy spells, so the runner keeps a 6-second gap between calls. **A busy (503) or timed-out reply still counts against the 20** (2026-11-30: 13 of one day's 20 requests came back busy), so the runner waits 2, 5 and then 10 minutes and then stops, rather than retrying often. It records the time spent waiting apart from the time to answer, and the published latency leaves the waiting out; records made before that change have no latency. The same limit means the app's daily cap of 25 questions per visitor is above what the provider allows for the whole site.

### Variables to vary

Model · schema detail (names / +types / +samples) · sample-value redaction · repair retries (0/1/2) · column semantics (none / inferred / confirmed) · **cleaning (raw / cleaned)** · **table count (one / two)** · dataset width.

One factor at a time, then the best combination.

---

## 15. CI

**Built: `.github/workflows/evaluate.yml`**, close to the sketch below but with pinned actions, a gold-set check first, `score.py --check` before the pull request, the run folder kept as an artifact, and 150 minutes. **Its Monday schedule is off** while the model is on the free tier (owner's choice, 2026-11-22): runs are resumed by hand with `scripts/eval.ps1`, and `WEEKLY_RUNS` in `lib/results.ts` makes the page say so. Turn both back on together once billing is on. It needs the `MODEL_API_KEY` secret, the `MODEL_ID` variable, and *Allow GitHub Actions to create and approve pull requests* switched on.

```yaml
# .github/workflows/evaluate.yml — the original sketch
name: evaluate
on:
  schedule: [{ cron: '0 3 * * 1' }]   # Mondays 03:00 UTC
  workflow_dispatch:
jobs:
  run:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: astral-sh/setup-uv@v5
      - run: uv run harness/run.py --split test --out public/results.json
        env: { MODEL_API_KEY: '${{ secrets.MODEL_API_KEY }}', MODEL_ID: '${{ vars.MODEL_ID }}' }
      - run: uv run harness/score.py public/results.json
      - uses: peter-evans/create-pull-request@v7
        with: { commit-message: 'eval: weekly run', branch: eval/weekly, title: 'Weekly evaluation run' }
```

Open a PR rather than pushing to `main`: a run that collapses should be reviewed, not silently published.

**Built: `.github/workflows/ci.yml`**, on every push to `main` and every pull request. It runs lint, `npm run typecheck`, `vitest`, the Playwright and axe tests, then a normal production build. Actions are pinned to commit SHAs, and the job gets read-only repository access. The scheduled `evaluate.yml` above should pin its actions the same way when it is written in phase 8, since the example's tags are out of date.

**Type checking a fresh checkout needs `next typegen` first**, because Next generates `LayoutProps` and the route types. `npm run typecheck` does both. `tesseract.js`'s install script, which only prints a donation message, is denied in `package.json` under `allowScripts`. Scheduled workflows are disabled after 60 days of inactivity on public repos — the weekly run keeps the repo alive, but check it after any quiet month. **Once Supabase is in (phase 10), the same weekly job should touch the database**, because a free project pauses after about a week of inactivity.

---

## 16. Testing

| Layer | Tool | Must cover |
|---|---|---|
| Unit | vitest | payload leak (§11) **over file, OCR and relay tables**; phrase claims (§11); SQL guard accept/reject **including share-link, pivot and relay origins, multi-statement, and the `error:true` case**; checks; `resultHash` order-insensitivity; share-link round trip; inflate cap; **cleaning fix → view → undo round trip**; **chart series cap at four**; token generation |
| Engine | vitest + real DuckDB-WASM, Playwright | `lib/duck/guard.engine.test.ts` — the guard against the actual parser, not a mock. `e2e/engine.spec.ts` — the browser equivalent: 1M rows, same-origin extensions, hostile statements, a runaway query |
| Component | vitest + jsdom | tab bar always renders five tabs; failed checks still visible after success; model prose renders as text, never HTML; **every page renders its no-data state without a dataset loaded** |
| E2E | Playwright | full keyboard path: load → fix a defect → confirm meanings → ask → switch tabs → edit SQL → re-run, no mouse. **Signed-out path end to end**, since that is the 30-second demo |
| A11y | axe-core | zero violations on all twelve routes, in both themes, **and with `prefers-reduced-motion: reduce` forced** |
| Perf | Playwright + `performance.memory` | 10k / 100k / 1M / 5M rows: load, query, peak memory. **Plus DuckDB + tesseract resident together**, the real ceiling on `/ocr` |
| Security | vitest + Playwright | **[SEC-NEW]** relay deny list (§22): private IPs, link-local, metadata endpoints, DNS rebinding, non-SELECT statements, oversized results. **RLS cross-user test** (§18) |

Playwright builds with `COLOPHON_UI_REVIEW=1` so `/ui-review` exists during tests. **Re-run `npm run build` afterwards before `npm start`**, or that page ships.

Record the perf table on Windows Chrome and on the Android phone, and publish the ceiling where it actually fails. The designs still carry `[SIZE LIMIT]` / `[ROW LIMIT]` placeholders until this table exists.

---

## 17. Performance budgets

| Budget | Target |
|---|---|
| First answer, bundled dataset, cold | < 30 s for a stranger with no key |
| DuckDB init | < 1.5 s |
| 1M-row Parquet load | < 6 s desktop |
| Query p50 / p95 | < 300 ms / < 2 s |
| JS on the landing route | < 180 kB gzipped |
| JS on a workspace route | < 320 kB gzipped before lazy chunks |

**First measurement, phases 1–2:** a generated 1M-row Parquet file was ready in 2.39–2.43 s, including engine start and the defect checks, and a full group-by took 134–166 ms (§8). Engine start alone, p50/p95 over a query set and the JS budgets have not been measured.

Do not import `lib/duck/*` from `app/page.tsx`, and **do not load the sample dataset on the landing route**. The landing page shows a *real* answer card built from a cached `Analysis` record committed to the repo — real output, no engine boot.

**Three things must stay lazy** or the budgets are fiction: DuckDB (on the pages that query), `tesseract.js` (on `/ocr`, the largest single dependency), and `motion` (through `LazyMotion`). Measure with `@next/bundle-analyzer` before phase 3 and after phase 9, and put both numbers in the case study.

---

## 18. Auth and the account

Supabase, free tier. Email and password plus Google OAuth, matching the sign-in design. Swappable: if the provider changes, this section is what gets rewritten and nothing else does.

**[SEC-NEW] The browser gets the anon key and nothing else.** `NEXT_PUBLIC_SUPABASE_ANON_KEY` is public by design and safe only because Row-Level Security is on. The `service_role` key bypasses RLS entirely and must never appear in a client bundle, a `NEXT_PUBLIC_` variable, or this repo. If a feature seems to need it in the browser, the feature is wrong.

**RLS is not optional and it is the single most likely thing to be got wrong here.** Every synced table carries `user_id uuid not null default auth.uid()` and a policy per operation. A migration that creates a table without its policy is a bug, so the policy goes in the same migration file:

```sql
create table analyses (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  payload bytea not null,          -- the encrypted envelope; see §19
  updated_at timestamptz not null default now()
);
alter table analyses enable row level security;

create policy "own rows readable"  on analyses for select using (auth.uid() = user_id);
create policy "own rows writable"  on analyses for insert with check (auth.uid() = user_id);
create policy "own rows updatable" on analyses for update using (auth.uid() = user_id)
                                                     with check (auth.uid() = user_id);
create policy "own rows deletable" on analyses for delete using (auth.uid() = user_id);
```

Same shape for `pins`, `meanings`, `recipes`, `settings`. **Test the policies, don't read them**: a Playwright test that signs in as user A, writes a row, signs in as user B and asserts the row is invisible. A policy nobody tested is a policy that might say `using (true)`.

**New Supabase projects need explicit Postgres grants for Data API access.** Projects created after mid-2026 do not expose tables through PostgREST by default — if a correctly-policied table returns nothing, check the grants before suspecting RLS.

**Delete means delete.** `on delete cascade` from `auth.users`, and the Settings page's *clear everything* wipes IndexedDB locally as well as the rows remotely. A delete button that leaves the local copy is a lie in the interface.

**The account screens are ahead of the backend.** `app/signin/AccountForm.tsx` validates in the page and keeps passwords and passphrases only in their form fields. Phase 10 adds real accounts, checks username uniqueness on the server, and derives the encryption key in the browser.

---

## 19. Encrypted sync — decided: passphrase, no fallback

**What syncs:** analyses, pins, column meanings, cleaning recipes, settings. **What never syncs:** dataset files, OCR images, database credentials, the user's model key, the passphrase.

**Decided 2026-11-19: a passphrase, and there is no unencrypted mode.** Synced work is encrypted in the browser with a key derived from a passphrase that is never sent, never stored and never logged. Email and Google accounts both set one — Google sign-in gives us no password to derive a key from, which is exactly why the passphrase is separate from the login. **Without a passphrase, sync stays off.** A lost passphrase means the synced work is unrecoverable, including by us, and the UI says so before it is set.

Do not ship a third option that sounds like encryption and is not — for example a key derived from something the server also holds.

```ts
// lib/sync/crypto.ts — WebCrypto only; no crypto dependency
const KDF = { name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000 };  // OWASP floor

export async function deriveKey(passphrase: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ ...KDF, salt }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function seal(key: CryptoKey, value: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12));          // fresh per record, never reused
  const data = new TextEncoder().encode(JSON.stringify(value));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
  return { v: 1, iv, ct: new Uint8Array(ct) };                     // v: so a future rotation is possible
}
```

Four rules: a **fresh IV per record** (an AES-GCM IV reused across two records with the same key leaks the plaintext relationship); the salt is per user and stored alongside; the derived key lives in memory only, never `localStorage`; and the envelope carries a version byte so the scheme can change without orphaning data.

**Conflicts: last write wins, by `updated_at`, per record.** Analyses are append-only so they rarely conflict; settings and meanings can, and a silently lost edit is worse than a visible one — surface a one-line notice when a remote record replaces a local one.

---

## 20. OCR

`tesseract.js` in its own worker, lazy on `/ocr` and nowhere else. It is the biggest dependency in the project; it must never be in the landing or Analyst bundle.

Pipeline: **deskew** (Hough-line estimate on the binarised image, rotate) → **table detection** (ruling lines where they exist, whitespace columns where they do not) → **per-cell recognition** with confidence → **header inference** from the first row.

**The honesty rule is the design rule.** `OcrRead.cells` carries `confidence` and `alternatives` for every cell, and the UI never silently rewrites a reading. A cell under threshold is underlined in `warning`, shows its crop enlarged, and offers the alternatives with their percentages. `corrected: true` is recorded when the user changes one, so `datasetOrigin === 'ocr'` plus the corrections let an answer say which figures were read from a scan.

Pick the threshold from the samples, not from a round number, and publish it. The deliberately hard sample on the start screen exists so the weak case is visible rather than hidden.

**No model call on this page.** A language model would happily "fix" `7l.50` to `71.50` and sound confident doing it, which is exactly the behaviour this product argues against. The engine's doubt is the product.

---

## 21. Environment and the user's own key

```
MODEL_API_KEY=                     # server only, never NEXT_PUBLIC_
MODEL_ID=
DAILY_SALT=                        # rotates the hashed-IP bucket for anonymous users
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=     # public by design; safe only because RLS is on
SUPABASE_SERVICE_ROLE_KEY=         # server only, and ideally not used at all
RELAY_ALLOW_PRIVATE=false          # [SEC-NEW] must be false in production. See §22
NEXT_PUBLIC_DAILY_CAP=25           # display only
ASK_DAILY_LIMIT=                   # optional, default 25 model requests per address per day
ASK_BURST_LIMIT=                   # optional, default 6 per minute
ASK_LIMIT_PREFIX=                  # optional, default "ask"; the limiter check uses its own
COLOPHON_UI_REVIEW=                # set to 1 only for browser tests; keeps /ui-review out of production
```

**[SEC] `NEXT_PUBLIC_DAILY_CAP` is display-only.** It exists so the UI can show "17 of 25 used". The client cannot enforce a cap on an endpoint it calls, so the handler keeps its own number and never imports this one.

**[AUDIT/SEC] Bring-your-own-key never touches our server.** The reference does this better than our original design: the browser calls the provider directly with the key in a request header — never a query string, which would land it in browser history, `Referer` headers and every proxy log on the path.

```ts
// lib/agent/byok.ts — runs in the browser, only when the user has set a key
export async function askWithUserKey(key: string, body: PlanBody) {
  return fetch(PROVIDER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
  });
}
```

Two paths: **no key** → `/api/ask`, our key, rate-limited; **user key** → straight to the provider, no limit, nothing of ours in the middle. The key lives in React state only — never `localStorage`, never a cookie, never synced, never in the share fragment. Closing the tab forgets it, and the interface says so.

---

## 22. [SEC-NEW] The Data Sources relay

**This is the most dangerous code in the project.** It takes a hostname from the user and makes a network connection to it from our server. That is the definition of Server-Side Request Forgery, and the usual target is not the user's database — it is our own infrastructure. Build it last, review it separately, and treat every item below as required rather than advisory.

**The threat.** An attacker types `169.254.169.254`, `localhost`, `10.0.0.5` or an internal hostname. Our server connects from inside the hosting network and relays whatever comes back. Cloud metadata endpoints, internal admin services and other tenants' databases are all reachable that way from somewhere, and the attacker needs no account to try.

**The controls, all of them:**

1. **Resolve first, then validate, then connect to the resolved address.** Resolve the hostname yourself, reject the address if it is private, and dial the **IP you validated** — not the hostname. Validating a name and then letting the driver re-resolve it is DNS rebinding, and it defeats the check.
2. **Deny list by address, not by string.** Reject loopback (`127/8`, `::1`), private (`10/8`, `172.16/12`, `192.168/16`, `fc00::/7`), link-local (`169.254/16`, `fe80::/10`, which covers the cloud metadata endpoint), `0.0.0.0/8`, multicast, and anything that is not a global unicast address. `RELAY_ALLOW_PRIVATE=true` exists for local development only and must be `false` in production — assert that at boot.
3. **Ports:** 5432 and 3306 only.
4. **TLS required**, certificate verified. No `rejectUnauthorized: false`, ever.
5. **One statement, read-only, row-limited**, composed server-side from the table name and limit — never a SQL string from the client. The table name is validated against the catalogue listing we just fetched, so it is an identifier we have seen, not text we were handed, and it is quoted on the way in.
6. **Refuse a user that can write.** Check the role's privileges and fail with a message explaining why, as the page's advice panel promises.
7. **Timeouts and caps:** connect 5 s, query 30 s, 500,000 rows, 64 MB relayed. Then close the connection — no pooling, because a pooled connection is a credential kept alive.
8. **Rate limit per account**, in the shared store, with a much lower ceiling than `/api/ask`.
9. **Log the shape, never the content.** When, which kind, how many rows, how long. Never the host, the user, the password, a value, or an error string from the database — driver errors quote your data back at you, so map them to our own messages before they reach the client or a log.
10. **Hold nothing.** Credentials and rows live in memory for the length of the request. No disk, no cache, no log. The receipt the UI shows says "held on our server now: nothing", and that sentence has to be true.

```ts
// app/api/import/route.ts — shape only
const Body = z.object({
  kind: z.enum(['postgres', 'mysql']),
  host: z.string().min(1).max(253),
  port: z.number().int().positive().max(65535),
  database: z.string().min(1).max(64),
  user: z.string().min(1).max(64),
  password: z.string().min(1).max(256),
  table: z.string().min(1).max(64),       // validated against the catalogue, never interpolated raw
  limit: z.number().int().positive().max(500_000),
});

const addr = await resolveToGlobalUnicast(body.host);   // throws on private/link-local/loopback
if (!addr) return refuse('That address is not reachable from here.');
// dial addr, not body.host
```

**The acknowledgement checkbox is not a control.** It is honest interface, and it belongs there, but it protects the user's understanding, not the server. Nothing in this section may be skipped because the user ticked a box.

---

## 23. Build order

Each phase ends with something demonstrable. Do not start the next until the acceptance line passes.

| Phase | Build | Done when |
|---|---|---|
| 0 | Repo, pins, `.gitattributes`, `.gitignore` check, `lib/types.ts`, lint boundaries | **DONE.** `npm run build` and `npm test` pass, and the code is on GitHub |
| — | **Frontend stage** (owner's decision): 22 boards, tokens, theme, frame, components, sample state | **DONE.** Every page renders in both themes with its no-data state |
| 1 | DuckDB worker, **self-hosted extensions (§8)**, file load with progress, profile, SQL Lab (all three states) | **DONE.** 1M-row Parquet loads and queries without freezing the tab; the guard runs in a real browser against a same-origin extension |
| 2 | Cleaning engine: detectors, view builder, undo, recipe | **DONE.** A defect is detected, fixed, undone, and the recipe replays on reload |
| 3 | `/api/ask` with shared rate limiting, structured output, guard, repair loop, agent timeline, Sent tab | **DONE.** A failed query repairs itself, both steps stay in the record, and the limiter holds across two local instances |
| 4 | Answer card: five tabs, click-a-figure-to-rows, checks, auto chart, *computed after N fixes* | **DONE.** The payload-leak and phrase tests both pass in CI |
| 5 | Clarify and unanswerable paths, meanings strip, second table + join key | **DONE.** All three outcomes reachable from the chips; a two-table question answers |
| 6 | Dashboard and Pivot Tables | **DONE.** Both render from the loaded file's columns alone, and a pivot cell opens its rows |
| 7 | Gold set incl. two-table, `requires_cleaning` and adversarial; dev/test split | **DONE.** 40+ questions with reference SQL, split recorded |
| 8 | Harness, `results.json`, `/accuracy`, scheduled workflow | The page renders a real run and names a missing one. **Built; the missing-run half passes, the real run waits on quota** |
| 9 | Experiments, one factor at a time, incl. raw vs cleaned | Configuration table with paired effect sizes; the cleaning gap published |
| 10 | Auth, **RLS with its tests**, passphrase-encrypted sync, Settings | User B cannot see user A's rows, proven by a test; delete clears both sides |
| 11 | Reports, OCR Center | A report downloads with its Data notes; a hard scan shows its uncertain cells |
| 12 | **Data Sources relay, after its own security review** | The SSRF suite in §16 passes; every claim on the receipt is true |
| 13 | Share links with guard + inflate cap, Markdown export, a11y pass, red team | axe clean on all twelve routes in both themes; hostile links and relay requests refused |
| Deploy | Vercel production deploy, environment variables set | A stranger can open the URL signed out, and the acceptance lines for 1, 3, 12 and 13 still pass on the deployed app |
| 14 | Head-to-head (three bands), case study | Wins, ties, losses and the two credits to the reference all reported |

**Phase 8 is built and waiting on its first test run**, which the free tier's 20 requests a day cannot finish in one day (§14). Phase 9, the experiments, follows.

**Deployment last is the owner's decision, and it concentrates risk.** Worker serving, extension fetching, bundle size, CSP and function behaviour all differ between `next dev` and Vercel, and finding out at the end is the expensive way. Cheap mitigation, strongly recommended: **one throwaway preview deploy at the end of phase 1**, purely to confirm the worker and the vendored extension load there. Nothing public, no production env vars, not the Deploy step — just evidence that the riskiest runtime assumption holds. Phase 3's limiter check runs two local `next start` instances on different ports against the shared Upstash store, so that one needs no deploy.

**Phases 10–12 are where this stops being a browser toy and starts holding other people's credentials.** If time runs short, cut 11 and 12 and ship eleven surfaces honestly — a missing page is a scope decision, a leaky relay is a breach.

---

## 24. Pitfalls

- **Load every extension before `SET enable_external_access = false`.** Reversed, the guard's parser and Parquet both fail with an autoloading error. §8.
- **A third-party extension fetch is a dependency, not a detail.** Self-host it, keep signature verification on, and pin the path to the engine version. §8.
- **DuckDB worker must be same-origin.** Ours is, because the engine files are served from `public/duckdb/`. §8.
- **A busy single-threaded worker cannot answer a cancel.** Never await `cancelPendingQuery` without a limit. §8.
- **Engine errors and column types can carry row values.** Redact the error before a repair, and send `ENUM` rather than its value list. §11.
- **The free tier is slow and sometimes refuses.** A minute per request and an occasional 503 are normal; say so in the UI rather than retrying in a loop. §9.
- **`server-only` throws in unit tests.** `vitest.config.ts` aliases it to an empty module so `lib/server` can be tested.
- **The package version is not the engine version.** `@duckdb/duckdb-wasm@1.32.0` is engine `1.4.3`. Check with `pragma_version()`, and keep the Python harness equal to it.
- **[SEC-NEW] Pin DuckDB exactly.** Two 2025 versions of the DuckDB npm packages were briefly compromised; a floating range on that package buys nothing.
- **`json_serialize_sql` does not throw on a non-`SELECT`,** and reports `error:false` for two statements. Check `error` *and* `statements.length === 1`. §10.
- **Don't set COOP/COEP** unless you are using the COI bundle; they break embeds and buy nothing on the EH bundle. **CSP is worth having** — forbidding inline script turns a successful injection into a blocked load, and it does not break the worker.
- **[SEC] In-memory anything is per-instance on Vercel.** Rate limits, caches, counters. If two requests must agree about a number, it belongs in a shared store.
- **[SEC-NEW] A validated hostname that is dialled by name is not validated.** §22.1. The single easiest way to turn this project into an incident.
- **[SEC-NEW] A Supabase table without an RLS policy is world-readable to anyone holding the anon key**, which is everyone. The policy goes in the migration, and a test proves it.
- **[SEC-NEW] Reusing an AES-GCM IV across records breaks the encryption**, not just that record. Fresh 12 bytes every time.
- **Arrow is not JSON.** Convert with `table.toArray()` only for the rows you render; hash and check over Arrow directly for large results.
- **`JSON.stringify` key order is insertion order.** Build the payload object in a fixed order or the Sent tab's byte count looks unstable between runs.
- **A cleaning fix is a view, not an `UPDATE`.** The moment one becomes a mutation, the *see the fixes* link is lying and undo stops working.
- **Sample content must stay labelled.** The frontend was built before the data; an unlabelled sample figure that survives to the deploy step is the one failure that would discredit the whole accuracy claim.
- **Theme flip and charts.** Vega renders to canvas with resolved colours; subscribe to the theme change and re-render, or dark mode gets light-mode axes.
- **Four chart series, not five.** Enforce it in `lib/chart.ts`.
- **No circled numerals.** Out of the type system (§6) as well as the CSS.
- **`/ui-review` must not ship.** It exists under `COLOPHON_UI_REVIEW=1`; rebuild after browser tests before `npm start`.
- **tesseract plus DuckDB is the real memory ceiling.** Measure them resident together, and keep tesseract off every route but `/ocr`.
- **Licences.** Do not bundle a dataset until its licence is confirmed in writing in `public/datasets/README.md`.
- **Never write "fully private", and never "nothing leaves your device" or "files stay on your device" either.** The claim is two sentences: *files you open are read on this device; a database import passes through our server, and the page says so.* The phrase test in §11 fails the build if it drifts.
