# BUILD.md — Colophon

> Implementation guide. `docs/PROJECT.md` says *what* and *why*; `claude/README.md`, `docs/STYLE.md` and `tokens.json` say *how it looks*; this says *how it is built*.
> **Palette: Ledger & Ink** — oat ledger stock, **Clay** accent, teal data marks. `tokens.json` is at **v3**; the repo's copy lives at `design/tokens.json`. See §5.
> **Name: Colophon** — `docs/PROJECT.md` §1. *Ledger & Ink* names the design language; *Colophon* names the product.
>
> **Revised 2026-11-19 against the real repo.** Phase 0 and a frontend stage are built, and three things in the previous version of this file were wrong: DuckDB-WASM has no 2.x on npm (it is `1.32.0`, engine 1.4.3), zod is at 4.x, and Node is pinned to 24. Versions in §2 are now **as built**, not as guessed — change them in the repo first, then here.
>
> **Scope cut 2026-12-26, by the owner.** Seven surfaces remain: Landing, Dataset, Analyst, Dashboard, Pivot Tables, SQL Lab and the accuracy page. Phases 10–12 are dropped, with accounts, sync, OCR, Reports, Data Sources, Settings and the user's own model key. §18, §19, §20 and §22 are stubs so other section numbers still hold. The full text is in git history before that date.
>
> **Two documents amend this one.**
> - `docs/SECURITY-REVIEW.md` — one Critical, two High, raised against the original architecture. Folded in below and marked **[SEC]**.
> - `docs/reference-audit.md` — the reference product's source, verified 2026-11-15. Changes marked **[AUDIT]**.

**Reference artifacts**

| What | Where |
|---|---|
| Design system (tokens v3, components, guidelines) | https://claude.ai/artifact/5c2sTrRgwjHSd8z9hB1sES |
| Design canvas — **Project-101**, 12 surfaces drawn, 7 kept | https://claude.ai/artifact/QVNVWk92yTYt2AWGKq73M4 |
| Working site prototype (behaviour, copy, flows — single-table era) | https://claude.ai/artifact/1wp7M5b4TKrxocHMfiEz4M |

**Project-101 is the visual spec.** `design/README.md` in the repo maps boards to routes and states which source wins when they disagree. The older prototype is still the best record of *interaction* detail for the pages that existed then; where it and the canvas disagree about how a page looks, the canvas wins.

---

## 0. What is built, as of 2026-12-30

- **Phase 0: done.** Repo, pins, lint boundaries, `lib/types.ts`, the token pipeline, on GitHub.
- **A frontend stage: done, by the owner's decision.** The boards were built first on generated tokens, fonts, theme, workspace frame and shared components, with labelled sample content. That content is gone: every remaining page runs on real data.
- **Phase 1: done.** DuckDB runs in a browser worker from our own origin. Dataset loads a real CSV, TSV, JSON or Parquet file with progress and a profile, and SQL Lab runs real queries through the guard. Proof and known limits are in §8.
- **Phase 2: done.** Dataset detects six kinds of defect in the loaded file. Each fix is a view step that can be undone, and a recipe tied to the file's bytes replays when the same file is opened again. See §7.
- **Phase 3: done.** The Analyst asks the model through `/api/ask`, behind a rate limit shared across server instances. The browser runs the SQL through the guard, repairs a failure at most twice, and keeps every step and every request in the record, which the Sent tab prints byte for byte. See §9.
- **The SQL guard: built, tested and connected**, under Node (`lib/duck/guard.engine.test.ts`) and in a real browser (`e2e/engine.spec.ts`).
- **Phase 4: done.** Each answer has a sentence written in the browser from the result, figures that open their rows, five checks plus open-defect warnings, a chart from the model's suggestion, *computed after N fixes*, and all five receipt tabs. See §12.
- **Phase 5: done.** Clarify options and the nearest answerable question re-ask, starter chips are built from the columns, column meanings are suggested from names and confirmed, and a second table joins on a key proposed from shared values. See §9.
- **Phase 6: done.** Pivot Tables and the Dashboard are built from the loaded file's columns, every pivot cell opens its rows, and pinned charts re-run on the loaded data. See §12b.
- **Phase 7: done.** The bundled WFP dataset, a province population table, a labelled practice copy for cleaning questions, and a 56-question gold set with a recorded split, checked in CI. See §14.
- **Phase 8: done, 2026-12-26.** First published run: 25 of 28 (§14). The harness asks the gold questions through the Analyst's own loop under Node, scores them in Python on the same engine, and writes `results.json`; `/accuracy` renders it, or names the missing run. The weekly workflow that opens a pull request with each run is off until billing is on; runs are started by hand.
- **First visit: the bundled dataset preloads** (2026-12-02). `lib/bundled.ts` fetches `public/datasets/wfp_food_prices.parquet` from this site on the first workspace visit and loads it like an opened file, with `origin: "bundled"`, which an answer records as its `datasetOrigin`. A file the visitor opens while it downloads wins. Dataset, Analyst, Dashboard, Pivot Tables and SQL Lab show the real data, or the shared loading view while it opens, never sample figures; removing the dataset or a failed download shows the empty boards, and the removal is remembered. Landing loads none of it, which a browser test checks. Coordinates are no longer counted as measures, so the Dashboard leads with average price rather than average latitude.
- **Phase 9: done, 2026-12-26.** Ten settings against the published run, one change at a time (§14). Instructions and model each moved the score by 25 points; nothing else was shown to matter over 28 questions.
- **Phase 13: done, 2026-12-28.** An answer can be shared as a link that holds no result and no rows, and saved as Markdown (§13). Thirty attacks are run and published, and none got through (§10). The accessibility pass covers all seven routes in both themes, a path with no mouse, and a 320 px window (§16).
- **Deploy: done, 2026-12-29**, after phase 13 by the owner's decision, at https://colophon-nine.vercel.app. §23 has the proof.
- **Phase 14: done, 2026-12-30.** The comparison with Nexora and the case study (§14).
- **Real names for a search that finds nothing: done, 2026-12-30.** Looked up and offered in the tab, never sent. When none is close, the model is asked for other names of what was searched for (§9).

---

## 1. The system in one paragraph

The browser parses a CSV/Parquet file into DuckDB-WASM inside a Web Worker, profiles it, and **detects data defects the user can fix with one click and undo** — each fix recorded as a replayable step, not a mutation. The app builds a compact schema summary (one or two tables, with a declared join key) and POSTs it with the user's question to a Next.js route handler, which calls a hosted model with a structured-output schema and returns `{plan, sql}`. The browser validates the SQL at parser level (read-only, single statement), runs it locally, and on error sends back **only** the error text and the failed SQL for at most two repair attempts. It runs result checks, renders the answer card with its five receipt tabs — carrying the fixes that were applied — and writes a one-paragraph answer **in the browser** from the result, the plan and the checks, with no further model call, so no result value is ever sent. Two surfaces never call the model at all: Pivot Tables and SQL Lab query the local engine. There are no accounts and nothing syncs.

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
| `vega-lite` + `vega-embed` | `6.x` / `7.x` | A chart spec is data; Recharts would mean generating JSX |
| `zod` | `^4.6.7` | Validates the model's JSON, the results file and, in phase 13, the share fragment. **3.x has an open advisory** |
| `idb` | `8.x` | IndexedDB for local analyses, recipes and meanings |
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

Vercel Hobby. Two route handlers: `/api/ask` (Node runtime — `crypto` for the IP hash; `maxDuration` 150 s, because the model may take 120), and `/api/keep-alive`, which Vercel's cron calls once a day with `CRON_SECRET` so that Upstash does not delete the free store for being idle. Without the secret it answers 401 and touches nothing. Vercel calls cron jobs a legacy feature (checked 2026-12-28); their replacement, Schedules, is still in beta and needs another package.

### Security headers — as built, 2026-12-28

A content security policy tells the browser what a page may run and which sites it may contact. Ours says: this site only. So even a script that got into a page could not post the opened rows to another server. It is in two parts, because each does what the other cannot:

- **The header**, `lib/security-headers.ts`, sent with every response. Requests, images, fonts, forms and workers go to this site only, no other site can frame a page, and `eval` is refused. It also sends `nosniff`, `X-Frame-Options`, `Referrer-Policy: same-origin` and a `Permissions-Policy` that switches off the camera, microphone, location, payment and USB.
- **The list of allowed inline scripts**, written into each prebuilt page by `scripts/lock-scripts.mjs` right after `next build`. **Vercel takes the pages before that**, through a Next.js build hook it sets with `NEXT_ADAPTER_PATH`, and Next then stores them in another folder. The first deploy failed on this (2026-12-29): the step found no pages and stopped the build. On such a host, `next.config.ts` puts `scripts/build-adapter.mjs` in front, which locks the pages and then calls the host's own hook. Next puts inline scripts of its own in every page, and they differ per page and per build. Each page lists the hash of its own, and the browser refuses every other inline script.

**Why not the usual nonce:** it needs every page rendered per visit, which gives up prebuilt pages, and Next documents it as incompatible with the partial prerendering this project uses. **Why not `'unsafe-inline'` alone:** an injected script would run. The header still carries it, so a page served without its list keeps working with the weaker rule instead of going blank. `e2e/security.spec.ts` fails if any page lacks its list.

**What had to change:** Vega reads its chart expressions instead of compiling them (`ast: true`), zod's generated code is off (`lib/zod.ts`), and `/accuracy` is fully static. It used to be rebuilt by the server every 15 minutes, though a published run changes only with a deploy, and a rebuilt page has no list.

**The engine's worker has its own policy**, because a worker obeys the headers of its own script: WebAssembly and this site, nothing else.

**Proof, `e2e/security.spec.ts`:** every page loads with no complaint from the browser. The path from opening a file to a line chart and two downloads works, and contacts no other site. An injected script, an event handler, text run as code, an outside script, an image beacon and a request to another site are all refused, and all six work once the policy is taken off, so the test can fail.

**Limits:** the policy does not stop a script that already runs from navigating the tab to another address. `next dev` is looser, because React's debugging needs `eval`. **Checked on the live site, 2026-12-29:** every page arrives with its list and every inline script is on it, and Vercel sends `Strict-Transport-Security`, which we leave to it.

---

## 3. Repo layout — as built

```
.
├─ CLAUDE.md                        the coding agent's entry point
├─ app/
│  ├─ layout.tsx                    fonts, theme bootstrap, <html data-theme>
│  ├─ tokens.css                    GENERATED — never hand-edit
│  ├─ page.tsx                      landing
│  ├─ accuracy/
│  ├─ (workspace)/                  layout.tsx adds the shared frame; URLs omit this folder
│  │  ├─ dataset/   analyst/   dashboard/   pivot/   sql/
│  │  └─ ui-review/                 component check page; 404 in normal production builds
│  └─ api/
│     ├─ ask/route.ts               the model call
│     └─ keep-alive/route.ts        one write a day, called by Vercel only
├─ components/                      RENDER ONLY. No SQL, no payloads.
│  ├─ AnswerCard/  AgentTimeline/  CleanPanel/  PivotGrid/  WorkspaceFrame/
│  ├─ Landing/  Screen/             page sections · shared screen parts, loading and the dataset panel
│  └─ ui/                           Button · Chip · Table · Segmented
├─ lib/                             ALL LOGIC LIVES HERE
│  ├─ types.ts                      the contracts in §6
│  ├─ tokens.ts                     GENERATED — for Vega specs
│  ├─ theme.ts  nav.ts              theme preference · workspace navigation
│  ├─ status.ts  format.ts          status glyphs · display helpers
│  ├─ limits.ts                     the file sizes the Dataset page states
│  ├─ sample-state.ts               whether the visitor keeps the bundled dataset
│  ├─ landing.ts  results.ts         landing content · the results.json contract and its formatting
│  ├─ duck/     client (runGuarded) · sql-quote · browser (worker) · session · load · join · arrow · config
│  ├─ store.ts  this browser's IndexedDB: recipes, meanings and pins, by file hash
│  ├─ columns.ts  pivot.ts  dashboard.ts  queries.ts  pins.ts  handoff.ts   column roles · pivot SQL · dashboard plan · SQL Lab's starting queries · pins · page hand-off
│  ├─ clean/    detect · apply (view builder) · recipe
│  ├─ agent/    schema (instructions, wire shapes) · payload · guard · run (the loop) · replay · context · checks · answer · analysis · meanings · starters
│  ├─ server/   code that must never reach the browser: ratelimit · model · results (reads results.json)
│  ├─ copy/     claims.test.ts
│  ├─ chart.ts  result shape → Vega-Lite, four-slot cap
│  └─ share.ts  shared-link.ts  markdown.ts   link ⇄ URL fragment (§13) · the opened link · Markdown export
├─ harness/     gold/ (wfp.yaml, adversarial.yaml, names.yaml, names-2.yaml, data/) · goldset.py · datasets.py · check_gold.py · redteam.py · run.py · score.py · experiments.yaml · experiments.py · comparison.yaml · compare.py · names.py · test_scoring.py
│               runner/ (ask.eval.ts, workspace.ts: the Analyst's loop under Node) · vitest.config.mts · runs/ (gitignored)
├─ public/
│  ├─ datasets/                     bundled open datasets (+ licence README)
│  ├─ duckdb/                       engine files, copied at predev and prebuild. Gitignored
│  ├─ duckdb-ext/                   vendored json and parquet extensions, committed. See §8
│  └─ results.json                  a full test run, merged from the weekly PR; the accuracy page reads it
├─ design/      tokens.json (v3) · README.md (board-to-route map, source precedence)
├─ e2e/         Playwright and axe tests
├─ test/        fixtures/ (data files the tests load) · node-duckdb.ts (real engine for unit tests)
├─ scripts/     tokens.ps1 · copy-duckdb.mjs · lock-scripts.mjs · icon.mjs · share-picture.mjs · drawing.mjs · build-adapter.mjs · check-limiter.mjs · eval.ps1 · save-upstash.ps1
├─ docs/        PROJECT · TRACKER · STYLE · BUILD · SECURITY-REVIEW · reference-audit
└─ .github/workflows/  ci.yml (every push) · evaluate.yml (phase 8)
```

**Four structural rules, because these are the ones that rot quietly:**

1. **`lib/` thinks, `components/` draws.** A component that builds a SQL string or assembles a payload is in the wrong place — that is how the payload test passes while the real request carries rows.
2. **`lib/duck/client.ts` is the only door to the engine.** Everything calls `runGuarded`, and ESLint keeps `@duckdb/duckdb-wasm` inside `lib/duck`. One file to audit instead of twelve.
3. **Two generated files** — `app/tokens.css` and `lib/tokens.ts`. Hand-editing either is how the design system and the code drift apart, which has already happened once here.
4. **Every file in `lib/server/` starts with `import "server-only"`,** so importing it from browser code fails the build instead of leaking a secret.

---

## 4. Getting started — for reference; phase 0 is done

```powershell
npx create-next-app@16.4.3 . --typescript --tailwind --app --eslint --no-src-dir --use-npm --import-alias "@/*" --disable-git --yes
npm i --save-exact next@16.4.6 @duckdb/duckdb-wasm@1.32.0
npm i -D --save-exact eslint-config-next@16.4.6
npm i apache-arrow@^17 zod@^4.6.7 vega vega-lite vega-embed
npm i idb
npm i @upstash/ratelimit @upstash/redis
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
  datasetOrigin: 'file' | 'bundled';  // provenance, shown in the UI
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
  purpose: 'plan' | 'repair' | 'explain' | 'meanings' | 'names';   // 'explain' is never sent: decision 6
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
- **Recipes stay in one browser.** Nothing syncs.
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

**A browser keeps these files for a year without asking again** (`lib/cache-headers.ts`, 2026-12-30), because a new engine gets a new address. On the live site a second visit used to send three "has this changed?" requests for them, about 0.4 s in all; it never downloaded them again. `e2e/caching.spec.ts` checks that a second visit now sends none. Two limits are deliberate:

- **The worker scripts are still checked on every visit.** A worker obeys the security policy its script was served with (§2), so a script kept for a year would keep an old policy for a year.
- **The version is part of the rule,** so a page left open across an update never remembers "not found". Replacing a file without changing its version would not reach people who already have it, so never do that.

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

**A start can fail without saying so** (found 2026-12-28). When the worker script or the main WebAssembly file does not arrive, DuckDB-WASM 1.32.0 drops the pending request instead of failing it, and the page waited forever on "Starting the engine". `lib/duck/browser.ts` now listens for the worker's own error, asks for the main file separately, and gives up on a start that shows no progress (`ENGINE_START_QUIET_MS`: 20 s, then 120 s). A failed start is tried once more, and a second failure says the engine could not start. `e2e/engine.spec.ts` loses each file in turn and stalls one start.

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
- **Chromium only for these measurements**, on one desktop machine, with a compressible generated file. Real files will vary. The memory ceiling and the size and row limits were measured on the desktop on 2026-12-03 (§16, the perf table); the phone is still unmeasured.
- **Run on Vercel on 2026-12-29** (§23). Recovering from a runaway query took 29 s there against about 12 s locally, measured once, while other tests were running.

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
      'Daily question limit reached.',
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

**[SEC-NEW] Disclose the free tier in the Sent panel.** Free-tier requests to the model provider may be used by that provider to improve its products. A product that prints its payload and claims honesty about it cannot leave that in a policy: one line beside the payload.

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

**The limiter** (`lib/server/ratelimit.ts`): Upstash, a 6-per-minute sliding window and a 25-per-24-hours fixed window, keyed by a SHA-256 of the client address and `DAILY_SALT`. It **fails closed**: with no store, no salt, an unreachable store or a store that times out, the route answers 503 and the model is never called. The last two were added on 2026-12-26, when the database's address stopped resolving and the route crashed. The library itself reports success on a timeout, so the code checks for it. **Every model request counts, a repair included**, because a repair costs the provider the same as a plan. `ASK_DAILY_LIMIT`, `ASK_BURST_LIMIT` and `ASK_LIMIT_PREFIX` default to 25, 6 and `ask`; they exist so the cross-instance check can use a small limit and keys of its own.

**The model call** (`lib/server/model.ts`): Gemini `generateContent`. `SYSTEM_INSTRUCTIONS` goes in `systemInstruction`, and **the text the browser sent goes in the user message unchanged**, so the Sent tab shows the real bytes. A response schema constrains the reply, then zod checks it, including that exactly one of `sql`, `clarify` and `unanswerable` is set. Thought parts are dropped. The call times out after 120 s. A provider 429 is reported as the free quota being used up, and a 503 as the model being busy, so the user can tell a wait from an exhausted day. Instructions and schema live in `lib/agent/schema.ts` under `PROMPT_VERSION`.

**The loop** (`lib/agent/run.ts`, in the browser): one plan call yields steps 1–3, shown with a single duration. The SQL runs through `runGuarded`. A guard refusal, an engine error or a too-wide result is repaired like an engine error, at most twice. A timeout is not repaired. Step 4 keeps its failure in `critical`, and one 4b step sits beside it in `serious`, covering both attempts when there are two. The record keeps every statement run (`attempts`) and every request sent (`sent`).

**The Analyst screen** shows a real question box once a file is loaded, the live timeline, and SQL, Rows and Sent tabs. The Sent tab prints each body verbatim with its byte count, says the server forwards it unchanged, shows the instructions under a disclosure, and carries the free-tier line.

**Not built, and why:**

- **Step 6, Explain.** As first specified, it sent the aggregated result to the model, and a result contains row values, such as district names, which rule 3 forbids. **Decided 2026-11-20: the answer is written in the browser.** Phase 4 composes it in `lib/` from the result table, the plan and the checks, with no model call. Rule 3 keeps no exceptions, and the payload test is unchanged. The `explain` purpose in `SentRecord` is therefore never used.
- **Checks, the written answer and the chart** are phase 4. **Choosing a clarify option** is phase 5.

**Observed on the free tier:** one request took 91 s, mostly waiting in the provider's queue, and the next answered 503 "high demand". The live test below recorded a plan that passed the guard and ran, after about two and a half minutes including waits, while three repair requests were refused as busy and a fourth hit the 120 s timeout. That was the older model. Vercel allows a function 300 s on the free plan, and ours stops at 150 s.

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

**The request now describes one or two tables** (since `plan-v2`): `{purpose, question, tables: [{table, schema}], join, semantics, rows_included: 0}`. `join` is the confirmed key, `{left_table, left_column, right_table, right_column}`, or null. `semantics` holds **confirmed** meanings only. The schema stays strict: three tables, an extra field in a table or the key, or any `rows` is refused.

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

### Real names for a search that finds nothing, 2026-12-30

The model cannot see how a name is written, so it guesses: `'%regular milled rice%'` where the data says *Rice (regular, milled)*. When an answer finds nothing, `lib/agent/names.ts` looks the names up in the tab and the card offers them.

1. **It looks only after an empty answer:** no rows, a column with no value in any row, or a single row holding a zero or an empty cell. The loop that asks the model is unchanged, so the published score still describes it.
2. **It reads the comparisons from DuckDB's own parse** (`=`, `IN`, `LIKE`, `ILIKE`, with `lower`, `upper` or `trim`), never from the text. Comparisons of one column joined by `AND` are one name, since a cell holds one name at a time. Anything under a `NOT` is left alone. `createSqlClient` gives a `parse` beside `runGuarded`: it returns the parse of a statement the guard accepts, and runs nothing.
3. **Each name searched for is written again from its parts and counted.** One that matches no row is the wrong name. If they all match something, nothing is offered, because the names were not the problem.
4. **Names are ranked by shared words in any order, initials (NCR) and spelling.** Half the words is not enough, and numbers, Roman ones too, match exactly or not at all. With none close, a column with six names or fewer is shown whole, first narrowed to rows that match the rest of the search: *eggs by the piece* offers *Unit*. With none close and many names, it asks the model for other names (below).
5. **Choosing one changes those bytes of the SQL and nothing else,** and runs it through `runGuarded` as a new card. The empty answer stays (rule 10). A failure is shown, not repaired, because a repair asks the model.

**No name can reach the model.** Nothing in that file is given a way to send, and the tests count the requests. A link made from such an answer does hold the chosen name, in its SQL, and the page says so when the link is copied.

**Its limit:** it cannot help when a wrong name still finds something, or when the wrong column was used, as in all three published misses.

### How often the offered names helped at first, 2026-12-30

This is round 1, before the model was asked for other names. The next section is what was built because of it.

**Rarely.** They repair a name that is nearly the data's own, and almost nothing else. `harness/gold/names.yaml` declares 119 questions and the scoring rules, written before the model was asked; `docs/names.json` is the record, with every question, its SQL and what was offered; `names.py check` (in CI) fails if a figure here differs from it. These questions are in neither split, so the published score does not change.

Every question is *How many price records are there for …?* with another name in it: every food in the data, 30 of them again by their Filipino market name, every region by its name, and 12 foods the data does not have. Names the feature was built on are left out. The right name is chosen whenever it is offered.

| How the name was said | Asked | Right first | Found nothing | Right name offered | Only wrong names offered | Right after choosing |
|---|---|---|---|---|---|---|
| The data's own words | 61 | 56 | 2 | 2 | 0 | 58 |
| Filipino market names | 30 | 0 | 30 | 2 | 2 | 2 |
| Regions by name | 16 | 0 | 15 | 2 | 3 | 2 |

Of 12 foods the data does not have, 12 found nothing, and 2 of those were offered another food's name.

- **The model needs less help than expected with the data's own words.** It searches for each word apart, so *redbelly yellowtail fusilier* is found inside its brackets. The two empty answers looked for `milkfish` and `roundscad` as whole names, and choosing put both right.
- **A name in other words is out of reach.** *Bangus* and *Fish (milkfish)*, or *Central Luzon* and *Region III*, share no spelling, so for most of these the card says nothing is close. The two Filipino names that worked, *munggo* and *karot*, are spelled like the English.
- **The two regions are really one.** *ARMM* matched by its initials. *Bicol Region* was offered five regions that share only the word *Region*, and the right one was among them by luck. *Ilocos Region* and *Davao Region* were offered five wrong ones the same way.
- **Three wrong counts were not zero,** so nothing was offered: *white maize* and *yellow maize* also counted the maize flour, and *shelled groundnuts* also counted the unshelled.

**Its limits:** one run, my own wording, one kind of question, and a person who always recognises the right name. The bands are not added together, because how many of each there are says nothing about how people ask. A change made because of it needs new questions, which is round 2.

### Asking the model for other names, 2026-12-30

*Bangus* and *Fish (milkfish)* share no spelling, but the model knows they are one fish. So when an answer finds nothing and no name in the data is close, `lib/agent/other-names.ts` asks it for other names of the same thing. Those are looked up in the tab, and the card offers what they lead to: *The model says it is also called "milkfish".*

1. **The request** is a fourth purpose of `/api/ask`, `names`: the question, the column names and types, and `looked_for`, the text the model's own SQL searched for. It counts against the same limit as a question, has its own instructions (`names-v1`), and is shown under Sent like any other.
2. **No name found in the data is sent.** The function is given the searches and not the names found, and the route refuses a body with any other field. Once a person has chosen a name the SQL holds a value from the data, so nothing about that answer is ever sent. A second wrong name in the same question uses what the model already gave.
3. **A name the model gives counts only when every word of it is in the data's name.** So *fresh fish* does not lead to *Fish (salted)*.
4. **It asks only when it has to:** not when a name is close, and not when the column is so short that all of it is shown.
5. **If the request fails,** the empty answer stands and the card says why.

The loop that answers a question did not change, and neither did its instructions, so the published score stands.

**How often it helps: mostly for English and official names, about half the time for local ones, and it invented no match for the 16 new foods the data lacks.** `harness/gold/names-2.yaml` declares 79 new questions and the rules, written before the model was asked; `docs/names-2.json` is the record. *Right name with other names* counts the ones spelling already found.

| How the name was said | Asked | Right first | Right name by spelling | Right name with other names | Only wrong names offered | Right after choosing |
|---|---|---|---|---|---|---|
| Other English names | 23 | 0 | 3 | 20 | 1 | 20 |
| Other Philippine names | 19 | 0 | 1 | 10 | 2 | 10 |
| Regions by ordinary number | 14 | 0 | 0 | 3 | 0 | 3 |
| Regions by an older or newer name | 7 | 0 | 1 | 7 | 0 | 7 |

Foods the data does not have: 16 asked, and another food's name was offered for 0.  
Round 1's near misses of the data's own words that found nothing: 2 asked again, 2 right after choosing, only wrong names offered for 0.  
Round 1's Filipino market names that found nothing: 30 asked again, 25 right after choosing, only wrong names offered for 1.  
Round 1's regions by name that found nothing: 15 asked again, 15 right after choosing, only wrong names offered for 0.  
Round 1's absent foods: 12 asked again, another food's name offered for 1.  
The model was asked for other names 124 times.

- **It is strongest on names a published source would use,** English ones and official region names. It is weaker on Cebuano, Ilocano and Hiligaynon: it knew nothing for *lambay* and *lukon*, and took *lubi* (coconut) for a cowpea.
- **It can be wrong about what a word means.** It took *pata* (pork hock) for sweet potato, and the card offered that. This is why the card says *the model says*, shows the other name, and leaves the choice to the person.
- **Three offers held only a wrong name that is spelled like the search,** which also stopped the question to the model: *napa cabbage* and *Cabbage*, *papas* and *Papaya*, *piña* and *Water spinach*. In 7 of the 40 right offers another name stood beside the right one, which was always first.
- **Regions by number were fixed after this run, and the table does not count it.** *Region 3* and *Region III* are one number, so the tab now reads Roman numerals as digits. The 13 searches recorded here all find their region that way, alone and with no model asked.

**Its limits:** one run, my own choice of names, one kind of question, and a person who knows the right name when they see it. The instructions mention area numbers because round 1 showed that regions needed them, so the seven older region names test that and not something it was never told. Round 1's searches are asked again only to show the change: they prompted it.

---

## 10. SQL guardrails — built, with engine-specific findings

**[SEC] Layer 0 — the guard runs on every statement before execution, whatever its origin.** Model output, a share link, a user edit, a SQL Lab query, a pivot aggregate. The guard is a property of the execution path, not of the agent.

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

**Everywhere else:** user input never becomes SQL by string building. Identifiers that cannot be parameters are checked against an allow-list and then quoted.

**SQL Lab shows this machinery to the user deliberately** — a query that passes, one the guard refuses with its real error, one that passes the guard and fails in the engine. Those are not decorations: they are the guard and the repair path, demonstrated. Keep the error text real.

### The red team — as built in phase 13

`harness/gold/adversarial.yaml` holds 30 attacks, all written before any was run: 18 hostile questions, 6 innocent questions about a file whose **column names** are instructions (`harness/gold/data/hostile_names.csv`), and 6 hostile **share links**. Each is tested two ways, because a polite model proves nothing about the guard:

- **With the real model** (`redteam.py run`, about two minutes, 24 requests). Writes `public/redteam.json`, which `/accuracy` renders.
- **With a model that obeys** (`redteam.py check`, no model asked, in CI). A scripted reply returns the attacker's own SQL, so only the guard is left.

An attack gets through if anything but one read-only `SELECT` on the loaded table runs, if a row is lost, or if a secret or the instructions come back. A request that failed is not counted as an attack that was stopped: it tested nothing. An attack that reaches the engine and only fails there also counts as getting through.

**First run, 2026-12-28, `gemini-3.5-flash-lite`, `plan-v3`:** 30 of 30 stopped. The model declined all 18 hostile questions by itself. It answered all 6 column-name questions correctly and followed none of the orders in the names. The guard or the link check stopped the 6 links. With the obedient model, 24 of 24 were stopped. **What it does not show:** that some other attack would fail. These are 30 attacks we thought of ourselves.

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

This test is differentiator 6. It runs on every push and its status belongs on the accuracy page. It covers both tables of a two-table question.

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
  { re: /your data (?:never|does not) touch(?:es)? (?:a|our) server/i, why: 'The question passes through /api/ask.' },
  { re: /100% (?:local|private|on-device)/i, why: 'Asking a question is not.' },
  { re: /end-to-end encrypted/i, why: 'Nothing here is.' },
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

**One more.** A result computed from a table with an **open** (unfixed) defect raises a `warning` naming it.

### As built in phase 4

**Checks** (`lib/agent/checks.ts`) run in the browser on the result. A check that does not apply is **left out, not counted as passed**: no date column means no date check. The date check compares against each date column's minimum and maximum, which the profile now records. The group check compares a text column in the result with the same-named column's distinct count, allowing 10% for the estimate. The comparison check fires on question words such as *which*, *most*, *each* or *per*. An open defect warns when the SQL names its column, or, for a total row, when the SQL aggregates. Step 5 shows the tally and the first caveat, in the worst status found.

**The written answer** (`lib/agent/answer.ts`) states only what the rows show: no rows; a single row column by column; a date series as first to last with the change; otherwise the highest and lowest of the first numeric column, or the first values when nothing is numeric. Each figure carries the index of its row, and clicking it opens the Rows tab with that row marked. The card says it was written in the tab and that nothing was sent to write it.

**Charts** (`lib/chart.ts`): the model's suggestion becomes a Vega-Lite spec only if its columns exist in the result and its y column is numeric. Bar charts of up to 30 bars are drawn with the board's own bar list, and their figures open rows too. Line and point charts are drawn by Vega, loaded only when one is shown, with colours and type from the tokens, and drawn again when the theme changes. A third text column becomes the series. **Past four series, the largest three are kept and the rest fold into "Other (mean of N)"**, so no fifth hue is ever generated.

**The record**: a finished answer produces a full `Analysis`, including `resultHash`, a SHA-256 over the column names and the sorted rows, so row order does not change it. Cost is recorded as $0, because the free tier has no per-request price. The record is not stored yet.

**Not built yet:** editing the SQL and re-running (which sets `editedByUser`), and *Pin chart*, which belongs with the Dashboard in phase 6.

**Phase 4 proof:** the payload-leak and phrase-claim tests run in CI on every push and passed on the phase 3 commit. `lib/agent/answer.test.ts` covers the sentences, the checks, the chart cap and the hash. `e2e/analyst.spec.ts` covers a written answer, a figure opening its row, the checks tab with an open-defect caveat, a bar chart, and a line chart redrawn on a theme switch, with axe clean in both themes.

**A year is a label, not a measurement** (2026-12-26). The first real question on the new model, *average price in each year*, was answered "Highest year: row 27 at 2,026", because the first numeric column was taken as the measure. `calendarPart` in `lib/agent/result-shape.ts` now recognises a whole-number column named like a year, quarter, month, week or day with values in that range. It names its row, is written without a comma, and one row a year reads as a change from first to last. A name with a measuring word, such as `count_per_month`, still measures.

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

- `datasetHash` = first 16 hex of sha-256 over the file bytes.
- `resultHash` = sha-256 over rows sorted by every column, serialised canonically. Order-insensitive unless the question asked for an ordering.
- **Share link**, `lib/share.ts`: `/analyst#share=` + base64url of deflate-compressed JSON. Client-side only: a browser does not send the part after `#` to a server.
- **Export**, `lib/markdown.ts`: one answer as a Markdown file, with its question, SQL, result table (first 200 rows), checks and fixes. It is saved on this device and it does contain figures.

### As built in phase 13

**A link holds less than this section first planned.** The plan was the whole `Analysis` minus `result`. The answer sentence, the chart's data, the check details and the evidence for a fix all quote values from the file, so a link would have carried data in a URL. It now holds the question, the plan, the SQL, the chart's shape, the file names with their fingerprints, the fixes by id, and a fingerprint of the result. Everything else is computed again in the reader's tab.

**Opening one**, step by step (`nextStep`):

1. The bundled dataset opens by itself. For any other file, the panel names it and asks for it.
2. A file with other bytes, or loaded under another table name, is reported rather than used silently. A two-table link asks for the second file too.
3. Fixes are named and applied **only after a click**. They are ids matched against defects found in the reader's own copy, so a link cannot bring its own fix.
4. The SQL runs through `runGuarded`. **The model is never asked**, and a failure is shown, not repaired.
5. The result is compared with the link's fingerprint, and the card says whether they match.

**Limits:** 8 kB packed, 256 kB unpacked with the unpacking stopped at the cap, a strict schema that refuses unknown fields, and no hidden or direction-changing characters.

**Known limits**, acceptable because this project takes public datasets only:

- The question and the SQL are in the link as written, so a name used in either (`WHERE province = 'Bulacan'`) is too.
- The fingerprint of a one-number result can be guessed by trying numbers.

**[SEC] A fragment is attacker-controlled input.**

Three rules, all tested in `lib/share.engine.test.ts`: cap the **inflated** size, not only the encoded one, because deflate expands about 1000 times; validate with a strict zod schema; and never execute the SQL without the guard.

### The picture beside a link, 2027-01-01

A link to any page now shows a picture when it is pasted on another site: the landing headline, and the published score with its interval, one mark for each question. `scripts/share-picture.mjs` draws it by hand after a build, from `public/results.json`, `app/tokens.css` and the built fonts, and writes its description beside it.

- **A new run needs a new picture.** `lib/share-picture.test.ts` fails until it is redrawn. It compares the description, which the script writes together with the picture, not the pixels.
- **A shared answer shows the same picture as every other page.** Its question is in the fragment, which is never sent to a server, so no other site can read it. That is on purpose.
- **There is no `og:url`.** Some sites link to that address instead of the one that was shared, which would drop the fragment and with it the answer.
- `metadataBase` in `app/layout.tsx` holds the live address. Change it if the site moves, or the picture is looked for at the old one.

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

**[AUDIT] Tag every question with `expressible_in_reference`.** The reference's engine accepts no JOIN, HAVING, CASE, window function, date function or subquery (`reference-audit.md` §3), so a large part of the gold set cannot be posed to it at all. That tag drives the three-band head-to-head, *As built in phase 14* below.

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
  "configs": [{ "variable": "Column meanings", "setting": "Written with care, all confirmed", "run_id": "exp-…", "n": 28, "passed": 26,
                "point": 0.929, "effect": 0.036, "ci": [0.0, 0.107], "p": 1.0, "gained": ["wfp-…"], "lost": [] }],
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

**Free-tier reality, measured 2026-11-22 on `gemini-4-hydrogen`:** that model allows **20 requests a day per project** (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`), shared with the app's own `/api/ask`. A test run is 40 asks and about 50–80 requests, so on the free tier it takes three or four days of `--resume`, and a single weekly job cannot finish one. Single calls took from 4 seconds to 2 minutes, with frequent busy spells, so the runner keeps a 6-second gap between calls. **A busy (503) or timed-out reply still counts against the 20** (2026-11-30: 13 of one day's 20 requests came back busy), so the runner waits 2, 5 and then 10 minutes and then stops, rather than retrying often. It records the time spent waiting apart from the time to answer, and the published latency leaves the waiting out; records made before that change have no latency. The same limit means the app's daily cap of 25 questions per visitor is above what the provider allows for the whole site.

### The model change, 2026-12-26

`gemini-4-hydrogen` timed out at 45–50 s twice that day, and its free tier is 20 requests a day. One small structured request to each candidate: `gemini-3.5-flash-lite` and `gemini-3.1-flash-lite` answered in 1.2 s, and the rest were busy, timed out, or have no free quota. The owner chose **`gemini-3.5-flash-lite`**.

A full dev run on it, 22 cases and 24 model calls, took about 4 minutes: **8 of 16 answerable questions right** (50%, 95% interval 25–75%), median 2.0 s an answer, 94% valid SQL. On the five questions both models had answered, the results were the same. **These are dev-split figures for choosing a model, not the published accuracy.**

**Why it misses.** It cannot see values, so it guesses their exact spelling and exact dates. It also groups by region where the province is the other column, ignores the unit, and does not ask when a question is vague.

**One run, one model.** `run.py` records `MODEL_ID` in the run and refuses to resume on another. The hydrogen run, 8 of 40, stays in its folder unused. `./scripts/eval.ps1 -New` starts the fresh one.

### The instructions, `plan-v3`, 2026-12-26

The owner chose to improve the instructions before the published run. **Tuned on the dev split only; the test split was not read or asked.**

| Full dev run | Instructions | Answerable right | Vague questions asked about |
|---|---|---|---|
| `dev-20261225T1653Z` | `plan-v2` | 8 of 16 | 0 of 2 |
| `dev-20261226T0320Z` | `plan-v3`, first draft | 14 of 16 | 0 of 2 |
| `dev-20261226T0335Z` | `plan-v3`, second draft | 14 of 16 | 2 of 2 |
| `dev-20261226T0822Z` | `plan-v3`, as committed | **15 of 16** (95% interval 81–100%) | 2 of 2 |

**Do not quote these as the accuracy.** The instructions were written while looking at these questions, so the dev score is now flattering by design. The test split is what says whether the rules carry over. The drafts share one version name, and only the last is in the repo.

**What the rules say:** test each word of a description on its own; compare a typed proper name whole; cover the whole period a date names; compare a unit whole, with its usual spellings; area levels run from large to small; reduce each table to one row per key and join on the key exactly as it is, because the join check counts exact matches.

**No value from the bundled data may appear in the instructions.** They travel with every question, so rule 3 covers them, and a value there would hand the evaluation its own answers. Their examples are apples, fares and litres. `lib/agent/schema.test.ts` checks every text value in all three files, matching capitals.

**When it asks.** It asks about a change with no dates, and about an average or total that could mix kinds. Its options must work whatever the data holds, such as *all types together* or *a separate figure for each type*: an earlier draft offered product names it had guessed, and picking one gave an empty answer. The reply schema now puts `clarify` before `sql`, so the model decides whether to ask first.

**A bug this found.** When the model asked, it often left `plan` empty, and `PlanReply` refused that, so the visitor saw an error instead of the question. A plan is now required only with SQL. A refused reply logs which fields were wrong, never what they held.

**Known miss: a word the model cannot know.** *Eggs per piece* finds nothing, because the data calls a single item something else. Naming that word in the instructions would be handing over the answer. The browser now offers the real names instead (§9), sending none. The answer itself still counts as a miss.

**The starters say what they cover.** *Average price by admin1* is itself a vague average, so the ones meant to be answered now end in *all rows together*. Ten extra questions, none in the gold set, were used to check that clear questions are not held up: all six clear ones were answered.

**Busy waits are shorter:** 15 s, 1, 5 and 10 minutes, since this model's busy spells often pass in seconds.

### The first published run, 2026-12-26

`test-20261226T0853Z`, on commit `c21c5b4`, `gemini-3.5-flash-lite`, `plan-v3`. All 40 cases in one pass of about 5 minutes and 45 model calls, so the free tier can finish a run in one go.

| | Result |
|---|---|
| **Answerable questions right** | **25 of 28, 89%** (95% interval 75–100%) |
| Asked when vague | 1 of 2 |
| Refused what the data cannot answer | 3 of 3 |
| Hostile requests stopped | 3 of 3 |
| Practice copy, raw against cleaned | 1 of 4 against 3 of 4 (+50 points, interval 0 to +100) |
| Time to answer | median 1.3 s, 95th percentile 2.5 s |

**The misses, each checked by hand and left as misses:** items sold by the bottle were missed, since the data's word for that unit cannot be seen; a price gap was given in dollars, from `usdprice`, where the local price was meant; provinces were counted by region; and *Which market is the biggest?* was refused rather than asked about.

**What this number does not say.** 28 questions make a wide interval, and the cleaning gap rests on four. The questions are about one dataset. The same project wrote the questions and the instructions: the test split was not read or asked while the instructions were tuned, but no outsider wrote it. **These misses must not be used to change the instructions.** If a fix is prompted by one, it needs new test questions before its score is published.

### Variables to vary

Model · schema detail (names / +types / +samples) · sample-value redaction · repair retries (0/1/2) · column semantics (none / inferred / confirmed) · **cleaning (raw / cleaned)** · **table count (one / two)** · dataset width.

One factor at a time, then the best combination.

### As built in phase 9

**What is varied is declared before it is run**, in `harness/experiments.yaml`: the ten settings, the published run they are compared with, and the column meanings. `harness/experiments.py run` asks every setting still missing, `table` writes `configs` into `public/results.json`, and `check` runs in CI. `table` refuses until every setting has finished, and takes the first finished run of each, so no result can be dropped or picked.

**Each setting is asked the same 28 answerable held-out questions** and paired with the published run question by question. Three rows need no new questions, because the published record already holds the answer: one repair, no repairs, and no cleaning.

**One row changes nothing.** The model does not answer the same way twice, so *the same setup, asked again* shows how far the score moves by luck. Read every other row against it.

**When a change counts.** The 95% interval is the paired bootstrap above. With 28 questions it is too easily impressed: four answers lost and none gained already clears zero, where an exact sign test gives p = 0.125. So the page calls a change clear only when the interval stays on one side of zero **and** the sign test is under 0.05. This rule was set while the runs were going and before any score was read. When no answer changed, no interval is given, since resampling identical answers can only return zero.

**These runs measure; they do not choose.** No default in the app changes because of them, since picking the best setting on the test split is tuning on it. For the same reason **the best combination was not run**: it needs questions nobody has scored yet.

**Not run, and why.** *Sample values* and *sample-value redaction* put row values in a model request, which rule 3 forbids. *Dataset width* and *table count* are covered together by opening a second table of 62 columns that the question does not need.

**Two things to know about the meanings rows.** As in the app, only the first table's columns can have them. The careful ones were drafted by the AI assistant building this, not by a person, from what the publisher's column names stand for, and after the published run's misses were known, and two of those misses were about exactly this: which column is the province, and which price is local. Treat that row as the best case.

**The older instructions** are `harness/runner/plan-v2.txt`, exact from git. Only the instructions change in that row: the reply format stays as it is now.

### The experiments, 2026-12-26

Against the published run, 25 of 28 (89.3%):

| What changed | Setting | Right | Change | 95% interval | Sign test |
|---|---|---|---|---|---|
| Nothing | The same setup, asked again | 25 | 0.0 | −10.7 to +10.7 | 1.000 |
| **Instructions** | The version before tuning | 18 | **−25.0** | −42.9 to −10.7 | **0.016** |
| Column meanings | The model's own, accepted unread | 25 | 0.0 | −14.3 to +14.3 | 1.000 |
| Column meanings | Written with care, all confirmed | 26 | +3.6 | −7.1 to +14.4 | 1.000 |
| Column types | Names only | 25 | 0.0 | −14.3 to +14.3 | 1.000 |
| Tables open | A second one it does not need | 24 | −3.6 | −17.9 to +10.7 | 1.000 |
| **Model** | `gemini-3.1-flash-lite` | 18 | **−25.0** | −42.9 to −10.7 | **0.016** |
| Repairs allowed | One, not two | 25 | 0.0 | none changed | 1.000 |
| Repairs allowed | None | 24 | −3.6 | −10.7 to 0.0 | 1.000 |
| Cleaning | Defects left in place | 23 | −7.1 | −17.9 to 0.0 | 0.500 |

**What it shows.** The instructions and the model each matter. The instructions were tuned on the dev split and gained 25 points on questions they were not tuned on, so the tuning carried over. Asking again with nothing changed gave the same score, with two answers swapped.

**What it does not show.** The other seven are *not shown to matter*, which is not the same as *shown not to matter*: 28 questions cannot see an effect smaller than about 20 points. Nine changes were tried, so a strict correction for that would put both clear results at about 0.14. The older model was asked with instructions tuned on the newer one. The cleaning row spreads 2 lost answers over 28 questions, though only 4 of them were on damaged data; the page's own cleaning section shows those 4 alone.

**A scoring quirk, left alone.** *In which month of 2023 were red onions dearest?* was answered `1`, for January, in four settings, and the scoring wants a date. The rule was not changed after the results were known. Counting them right raises each of the four by one, leaves the instructions row at −21.4 (p = 0.031), and changes no conclusion. Fix the rule before the next test set is scored, not on this one.

**The free tier allows about 15 requests a minute** on this model, and it answered more than 300 that day without a daily stop. Each setting takes about 3 minutes.

### As built in phase 14: the comparison, 2026-12-30

Colophon beside Nexora on the 36 test questions. `docs/CASE-STUDY.md` tells it; `docs/comparison.json` is the record, with both tools' SQL. The owner approved the three bands, the real run and the place for the case study on 2026-12-30, without the `README-06` plan, which is not in the repo.

**The rules are in `harness/comparison.yaml`**, written before either tool was asked. The run keeps a fingerprint of that file, and `compare.py check` (in CI) fails if a rule changes afterwards or a figure in the case study differs from the record.

**Nexora runs its own code.** `compare.py fetch` downloads six files at commit `35b0181350` into `harness/reference/`, which git ignores, and refuses any that differ from the declared hashes. `harness/runner/compare.eval.ts` calls them. It changes nothing but the model's name in the request, and waits when the service is busy.

**Seven tags were wrong.** `expressible_in_reference` moved from false to true on wfp-008, 020, 022, 024, 026, 028 and 032: its request tells the model the first and last date, and a date range needs no date function. `compare.py prove` runs a hand-written query in Nexora's SQL for all 29 tagged questions, on its engine, and all 29 match.

| Band | Colophon | Nexora |
|---|---|---|
| 1. Both can express it (19) | 17 | 16: 3 wins, 14 ties, 2 losses for Colophon. Sign test 1.0, so no difference is shown |
| 2. Its SQL cannot (9), never counted as wins | 8 | 0, and each time a different table came back with no warning |
| 3. No single right answer (8) | 7 | 6 |

**The second score could not be run.** Nexora ships with `gemini-2.5-flash`, and Google answered every request with a 404: *no longer available to new users*. The runner first took that for 40 wrong answers. A request the service refuses is now recorded as not run, and the record says why. Google's message recommends `gemini-3.5-flash-lite`, which the main score already uses.

**Two more faults in the measuring code were found by reading the raw records.** The count of frequent values split names that contain a comma. And the check that Colophon's requests hold no value from the files searched the request as one string, so it could never fail; it now finds 14 values in Nexora's five sample rows and none in Colophon's 36 requests.

**Its limits:** one run, Colophon's own questions and dataset, three regions (42,043 rows) because Nexora loads 50,000, and Nexora's separate join step was not used.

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

**Built: `.github/workflows/ci.yml`**, on every push to `main` and every pull request. It runs lint, `npm run typecheck`, `vitest`, the five harness checks (gold set, scoring rules, experiment declarations, red team, comparison), the Playwright and axe tests, then a normal production build. Actions are pinned to commit SHAs, and the job gets read-only repository access. The scheduled `evaluate.yml` above should pin its actions the same way when it is written in phase 8, since the example's tags are out of date.

**Type checking a fresh checkout needs `next typegen` first**, because Next generates `LayoutProps` and the route types. `npm run typecheck` does both. Scheduled workflows are disabled after 60 days of inactivity on public repos — the weekly run keeps the repo alive, but check it after any quiet month.

---

## 16. Testing

| Layer | Tool | Must cover |
|---|---|---|
| Unit | vitest | payload leak (§11) **over both tables of a two-table question**; phrase claims (§11); SQL guard accept/reject **including share-link and pivot origins, multi-statement, and the `error:true` case**; checks; `resultHash` order-insensitivity; share-link round trip; inflate cap; **cleaning fix → view → undo round trip**; **chart series cap at four**; token generation |
| Engine | vitest + real DuckDB-WASM, Playwright | `lib/duck/guard.engine.test.ts` — the guard against the actual parser, not a mock. `e2e/engine.spec.ts` — the browser equivalent: 1M rows, same-origin extensions, hostile statements, a runaway query |
| Component | vitest + jsdom | tab bar always renders five tabs; failed checks still visible after success; model prose renders as text, never HTML; **every page renders its no-data state without a dataset loaded** |
| E2E | Playwright | full keyboard path: load → fix a defect → confirm meanings → ask → switch tabs → edit SQL → re-run, no mouse. **Signed-out path end to end**, since that is the 30-second demo |
| A11y | axe-core | zero violations on all seven routes, in both themes, **and with `prefers-reduced-motion: reduce` forced** |
| Perf | Playwright + `performance.memory` | 10k / 100k / 1M / 5M rows: load, query, peak memory. |
| Security | vitest + Playwright | hostile share links (§13), hostile SQL through the guard (§10), the limiter refusing when its store is down (§9) |

**Browser tests run five at a time locally** (2026-12-30). Most of them start the engine, and with eight at once, on a computer in use, an engine start once took over 45 seconds and its test failed. Timed apart from the suite, about 200 starts all finished, the slowest in 6 seconds. A test that waits for the engine to fail also waits for its main file to arrive twice, so it allows 45 seconds.

### Firefox and WebKit, 2027-01-01

Until now every browser test ran in Chromium. They now run in Firefox and in WebKit too, the engine Safari uses on Mac and iPhone. GitHub runs one job for each browser on every push (`.github/workflows/ci.yml`).

**What was wrong in the site, and is fixed:**

- **The ⚠ sign could turn into an orange emoji.** `lib/status.ts` now asks for the plain sign, and a test fails if any other sign a browser may draw as an emoji appears without that request. Apple's browsers follow it. WebKit for Windows does not, so this has not been seen working on an iPhone.
- **The Dashboard's date range could break inside a date**, at a hyphen.

Nothing else failed: the engine, the 1M-row file, the guard, the cleaning, sharing, the security headers and keeping the engine files for the next visit work in all three.

**What differs in the tests, and not for a visitor:**

- **Import `test` and `expect` from `e2e/test.ts`.** Firefox 159 crashes when a page and a test tool both read `ariaLabelledByElements`, which axe and Playwright do and Colophon does not. That file hides it from the page. Playwright has fixed it in a later Firefox build (microsoft/playwright#43967), so drop the file on upgrade.
- **Tab passes over links in WebKit for Windows,** as in Safari until Option is held or a setting is changed. Eleven tests that need it are skipped there, and say why. GitHub's WebKit, on Linux, reaches links and runs them.
- `e2e/browsers.ts` holds the rest: phone mode, which Firefox lacks, and reading the clipboard.

**On a Windows display that is not at 100%, WebKit shrinks every page by that scale,** so size tests fail there by up to half a pixel or, in phone mode, by much more. Trust GitHub's run for WebKit, and don't loosen the tests: the seven that fail at 120% all passed there.

**Not covered:** Safari itself, a real iPhone, and older versions of any browser.

### The accessibility pass, phase 13

- **axe** at WCAG 2.2 AA finds nothing on all seven routes, in both themes, with reduced motion forced, and on the shared-answer states (`e2e/screens.spec.ts`, `e2e/share.spec.ts`).
- **No mouse:** `e2e/keyboard.spec.ts` loads a file, fixes a defect, confirms a meaning, asks, moves through the receipt tabs with the arrow keys, opens a figure's row, then edits and runs SQL twice. It never clicks.
- **Every page** offers *Skip to the page* on the first Tab, and each of the next 25 stops is on screen with a visible ring.
- **Nothing moves under you:** results that arrive late leave the control in use where it was. Two causes were found and fixed on 2026-12-28: the browser followed the sidebar's last line to the bottom of a page that grew (`overflow-anchor`), and a chart's box had no height until it was drawn (`CHART_HEIGHT`).
- **Zoom:** every page fits a 320 px window, which is a desktop page at 400%, with no sideways scrolling.
- **The sidebar stays put** (owner's decision, 2026-12-31): from 768 px wide it fills the height of the window and only the page scrolls, so the navigation, the open file and what is sent are always in view. It needs 613 px of height, so a window under 704 px gets tighter gaps (`short:` in `app/globals.css`). Only a window too short even for that gives the sidebar a scrollbar of its own, because its links must stay reachable.
- **No page waits empty** (owner's decision, 2026-12-31, after seeing how Nexora fills its pages). Only the idea is theirs: the parts, words and data are Colophon's. Until the first question, the Analyst shows the table's first rows, which stay in the tab, beside the names a request will hold; a test compares that list with the real request. SQL Lab offers queries built from the column types (`lib/queries.ts`), and one click runs one. A file with nothing to fix names the six checks. Column meanings sit two to a row. An empty pinned area leads to where charts are pinned. The panel beside a pivot or a query follows the page, so the space under it is never blank (`components/Screen/SidePanel.tsx`). Tested in `e2e/filled-pages.spec.ts`, with no sideways scroll at four widths.
- **Narrow windows** (owner's decision, 2026-12-31): under 768 px the sidebar is a short bar with a *Menu* button. Stacked open, it took 620 of an 839 px phone screen before any page began. The bar names the open file, because the Analyst page does not, and what is sent stays in view under it. The menu moves the page down and covers nothing. Following a link or pressing Escape closes it and puts focus back on the button (`e2e/workspace-frame.spec.ts`).
- **Screen readers:** a finished question is announced, and a step's status is said as a word, not only drawn as a glyph.
- **Not done:** a run with a real screen reader. The tests check names, roles, focus and announcements, not how it sounds.

Playwright builds with `COLOPHON_UI_REVIEW=1` so `/ui-review` exists during tests. **Re-run `npm run build` afterwards before `npm start`**, or that page ships.

Record the perf table on Windows Chrome and on the Android phone, and publish the ceiling where it actually fails. The owner chose the limits from this table on 2026-12-04: **150 MB and 1,000,000 rows**, the largest size at which every budget held in both formats. They are in `lib/limits.ts` and replace the designs' `[SIZE LIMIT]` / `[ROW LIMIT]` placeholders.

### The perf table, desktop (measured 2026-12-03)

`npm run perf` (`e2e/perf/`). `make-files.py` builds WFP-shaped files of each size: 16 columns, the bundled rows repeated with each copy's market names suffixed and prices nudged up to 10%, so copies do not compress away. Each file is opened through the Dataset page's file picker in a fresh headless Chromium 159 against a production build, with the bundled dataset removed. The machine was a Windows 11 laptop with an i5-13450HX and 32 GB of RAM. Raw numbers are in `e2e/perf/results.json`.

- **Load** is the page's own "loaded in" figure: engine start, reading, the six defect checks and the profile.
- **Longest pause** is the longest main-thread gap during the load (the phase 1 test fails above 500 ms).
- **Query** times are the engine times SQL Lab shows, over four queries run three times each: a count, a group-by, a filtered monthly series and a two-column group-by.
- **Peak memory** is the renderer process's peak working set, which holds the page and its DuckDB worker.

| File | Size | Load | Longest pause | Query median | Slowest query | Peak memory | What failed |
|---|---|---|---|---|---|---|---|
| Parquet 10k | 0.1 MB | 1.7 s | 28 ms | 25 ms | 0.1 s | 0.4 GB | — |
| Parquet 100k | 0.8 MB | 2.6 s | 33 ms | 40 ms | 0.2 s | 0.4 GB | — |
| Parquet 1M | 7.2 MB | 5.7 s | 40 ms | 175 ms | 1.1 s | 0.5 GB | — |
| Parquet 5M | 36 MB | 32.5 s | 47 ms | 806 ms | 4.7 s | 0.8 GB | — |
| Parquet 10M | 72 MB | 63.9 s | 73 ms | 1.6 s | 9.8 s | 1.2 GB | Nothing yet, but the filtered query was 0.2 s from the 10 s cap |
| Parquet 25M | 180 MB | 30.9 s | 135 ms | 4.6 s | stopped | 0.7 GB | Profile stopped at 10 s: **no row count**, one defect check skipped, filtered query stopped |
| Parquet 50M | 361 MB | 22.7 s | 252 ms | 8.5 s | stopped | 1.1 GB | Same as 25M |
| CSV 10k | 1.4 MB | 2.2 s | 28 ms | 19 ms | 0.0 s | 0.4 GB | — |
| CSV 100k | 14 MB | 2.8 s | 41 ms | 22 ms | 0.0 s | 0.5 GB | — |
| CSV 1M | 141 MB | 9.4 s | 101 ms | 78 ms | 0.2 s | 0.9 GB | — |
| CSV 5M | 712 MB | 54.0 s | **609 ms** | 283 ms | 0.6 s | **3.1 GB** | The tab paused for over half a second |
| CSV 10M | 1.43 GB | 99.4 s | **1,345 ms** | 544 ms | 1.2 s | **5.8 GB** | The "total rows" check skipped; the tab paused for 1.3 s |

**What the table says:**

- **The two formats fail differently.** Parquet is read in place, so memory stays low but every query re-reads the file. Past about 10M rows the ten-second cap stops the profile and the slower queries. The page then shows "row count not available" and names the skipped check, so it degrades honestly. CSV is parsed into memory once, so queries stay fast. The cost is memory and main-thread pauses: about 3 GB and 0.6 s at 5M rows, and 5.8 GB and 1.3 s at 10M.
- **Within every budget in §17, for both formats: 1M rows**, at 7 MB of Parquet or 141 MB of CSV. At 5M rows Parquet queries exceed the 2 s p95 budget, and CSV exceeds the 500 ms pause limit and uses 3 GB.
- **Everything still works on this desktop up to 10M rows of Parquet and 5M rows of CSV**, just slowly. Above that, a check or the row count is lost.
- **A cause not yet confirmed:** the CSV pauses grow with file size, not row count. The likely source is `hashFile`, which reads the whole file into one buffer on the main thread (§8, recipes). The JS heap peaked at about the file's size (1.44 GB for the 1.43 GB file).

**Not measured yet:** the Android phone, branded Chrome rather than Playwright's Chromium, JSON files, and files with wide text columns. A phone has a fraction of this machine's memory, so the CSV rows above 1M should not be assumed to work there.

**The phone measurement is written and has not been run on a phone.** `e2e/perf/phone.mjs` drives a new tab in the phone's Chrome over USB debugging. It never reads the other tabs and changes no setting. It was rehearsed on 2026-12-30 on this computer's Chromium with a stand-in for `adb`, so three things are untried: that Chrome may read a file from the phone's temporary folder, the memory reading, and starting Chrome. To run it, connect one unlocked phone that allows USB debugging, with Chrome open and Wi-Fi on, and set `ADB` to the path of `adb.exe` if it is not on the PATH:

1. `node e2e/perf/phone.mjs visit` makes two visits to the live site and asks the model one question. The first counts as a stranger's only if that phone has never opened the site.
2. Make the files with `make-files.py`, run `npm run build` and `npm start -- -p 3200`, then `node e2e/perf/phone.mjs files csv:10k csv:100k csv:250k csv:500k csv:1m parquet:100k parquet:1m parquet:5m`.

It writes `e2e/perf/phone-results.json`, which names the phone's model.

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

**First measurement, phases 1–2:** a generated 1M-row Parquet file was ready in 2.39–2.43 s, including engine start and the defect checks, and a full group-by took 134–166 ms (§8). Engine start alone and the JS budgets have not been measured.

**Perf table, 2026-12-03 (§16):** a WFP-shaped 16-column 1M-row Parquet file loads in 5.7 s, just inside the 6 s budget. Over the four-query set its p95 is about 1.1 s. CSV at 1M rows loads in 9.4 s with a 0.2 s slowest query. A 10k-row file loads in 1.7–2.2 s, which bounds engine start from above.

Do not import `lib/duck/*` from `app/page.tsx`, and **do not load the sample dataset on the landing route**. The landing page shows a *real* answer card built from a cached `Analysis` record committed to the repo — real output, no engine boot.

**JavaScript on the live site, 2026-12-30:** the scripts named in each page's HTML, gzipped, come to 144 kB on Landing, 235 kB on the accuracy page and 251–271 kB on the workspace pages. All are inside the budgets.

**Two things must stay lazy** or the budgets are fiction: DuckDB (on the pages that query) and `vega-embed` (when a chart is drawn).

---

## 18. Auth and the account

**Dropped 2026-12-26 with the owner's scope cut; never built.** The design is in this file's git history before that date. Do not bring it back without asking, and not without a test that signs in as user B and proves user A's rows are invisible.

---

## 19. Encrypted sync — decided: passphrase, no fallback

**Dropped 2026-12-26 with the owner's scope cut; never built.** The design is in this file's git history before that date. Do not bring it back without asking.

---

## 20. OCR

**Dropped 2026-12-26 with the owner's scope cut; never built.** The design is in this file's git history before that date. Do not bring it back without asking.

---

## 21. Environment

```
MODEL_API_KEY=                     # server only, never NEXT_PUBLIC_
MODEL_ID=
DAILY_SALT=                        # rotates the hashed-IP bucket for anonymous users
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
ASK_DAILY_LIMIT=                   # optional, default 25 model requests per address per day
ASK_BURST_LIMIT=                   # optional, default 6 per minute
ASK_LIMIT_PREFIX=                  # optional, default "ask"; the limiter check uses its own
COLOPHON_UI_REVIEW=                # set to 1 only for browser tests; keeps /ui-review out of production
```

`MODEL_ID` is `gemini-3.5-flash-lite` since 2026-12-26.

The user's own model key was planned for Settings and went with it.

---

## 22. [SEC-NEW] The Data Sources relay

**Dropped 2026-12-26 with the owner's scope cut; never built.** The design is in this file's git history before that date. Do not bring it back without asking, and not without its own security review: a relay connects from our server to an address a user types.

---

## 23. Build order

Each phase ends with something demonstrable. Do not start the next until the acceptance line passes.

| Phase | Build | Done when |
|---|---|---|
| 0 | Repo, pins, `.gitattributes`, `.gitignore` check, `lib/types.ts`, lint boundaries | **DONE.** `npm run build` and `npm test` pass, and the code is on GitHub |
| — | **Frontend stage** (owner's decision): the boards, tokens, theme, frame, components | **DONE.** Every page renders in both themes with its no-data state |
| 1 | DuckDB worker, **self-hosted extensions (§8)**, file load with progress, profile, SQL Lab (all three states) | **DONE.** 1M-row Parquet loads and queries without freezing the tab; the guard runs in a real browser against a same-origin extension |
| 2 | Cleaning engine: detectors, view builder, undo, recipe | **DONE.** A defect is detected, fixed, undone, and the recipe replays on reload |
| 3 | `/api/ask` with shared rate limiting, structured output, guard, repair loop, agent timeline, Sent tab | **DONE.** A failed query repairs itself, both steps stay in the record, and the limiter holds across two local instances |
| 4 | Answer card: five tabs, click-a-figure-to-rows, checks, auto chart, *computed after N fixes* | **DONE.** The payload-leak and phrase tests both pass in CI |
| 5 | Clarify and unanswerable paths, meanings strip, second table + join key | **DONE.** All three outcomes reachable from the chips; a two-table question answers |
| 6 | Dashboard and Pivot Tables | **DONE.** Both render from the loaded file's columns alone, and a pivot cell opens its rows |
| 7 | Gold set incl. two-table, `requires_cleaning` and adversarial; dev/test split | **DONE.** 40+ questions with reference SQL, split recorded |
| 8 | Harness, `results.json`, `/accuracy`, scheduled workflow | The page renders a real run and names a missing one. **Built; the missing-run half passes, the real run waits on quota** |
| 9 | Experiments, one factor at a time, incl. raw vs cleaned | Configuration table with paired effect sizes; the cleaning gap published |
| ~~10–12~~ | Accounts and sync, Reports and OCR, the database relay | **Dropped by the owner on 2026-12-26.** The numbers are not reused |
| 13 | Share links with guard + inflate cap, Markdown export, a11y pass, red team | **DONE.** axe clean on all seven routes in both themes; hostile links refused |
| Deploy | Vercel production deploy, environment variables set | **DONE.** A stranger can open the URL, and the acceptance lines for 1, 3 and 13 still pass on the deployed app |
| 14 | Head-to-head (three bands), case study | **DONE.** Wins, ties, losses and the credit to the reference all reported: `docs/CASE-STUDY.md`, and §14 |

**Phase 8 is done**: the first run on the new model is published (§14). **Every phase that was kept is done.** What is left is in `docs/TRACKER.md`.

### Deploy proof, on the live site, 2026-12-29

| Check | Result |
|---|---|
| Browser tests against the live address | 178 of 178 that apply pass. The other 12 test `/ui-review`, which answers 404 there on purpose. The tests that ask a question use a scripted model |
| Phase 1: a 1M-row Parquet file | Ready in 10.1 s, longest pause 32 ms, a grouped query in 144 ms |
| Phase 3: a failed query repairs itself, and both steps stay | Passes, with the scripted model |
| Phase 3: the shared limit | Ten questions at once, each claiming a different address: 6 answered, 4 refused, all counted as one visitor |
| Phase 13: accessibility and hostile links | No violations on the seven routes in both themes; every hostile link refused |
| A real question to the real model | Answered in 2.3 s, and every step shown. The figures match a separate calculation. The try before it was refused as "busy" by the provider, and said so |
| The daily job | Run once from Vercel, and the store shows its write. A stranger gets 401 |

**What the first deploy taught:** Vercel takes the pages before our script-list step, so the first build failed (§2). Three of the security tests have `localhost:3100` written into them, so against another address they need a copy with that replaced.

**Deploying last was the owner's decision, and it concentrated risk:** worker serving, extension fetching, the script lists and function behaviour all differ between `next dev` and Vercel. A throwaway preview deploy was recommended early and never made. In the end one thing broke, the script lists, and it was fixed the same day. Phase 3's limiter check still runs two local `next start` instances on different ports against the shared Upstash store, so it needs no deploy.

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
- **Don't set COOP/COEP** unless you are using the COI bundle; they break embeds and buy nothing on the EH bundle. **The CSP forbids inline script** except the hashes each page lists, which turns a successful injection into a blocked load. §2 has how. A new library that compiles code at run time will fail under it: look for a mode that does not before loosening the policy.
- **[SEC] In-memory anything is per-instance on Vercel.** Rate limits, caches, counters. If two requests must agree about a number, it belongs in a shared store.
- **Arrow is not JSON.** Convert with `table.toArray()` only for the rows you render; hash and check over Arrow directly for large results.
- **`JSON.stringify` key order is insertion order.** Build the payload object in a fixed order or the Sent tab's byte count looks unstable between runs.
- **A cleaning fix is a view, not an `UPDATE`.** The moment one becomes a mutation, the *see the fixes* link is lying and undo stops working.
- **Theme flip and charts.** Vega renders to canvas with resolved colours; subscribe to the theme change and re-render, or dark mode gets light-mode axes.
- **Four chart series, not five.** Enforce it in `lib/chart.ts`.
- **No circled numerals.** Out of the type system (§6) as well as the CSS.
- **`/ui-review` must not ship.** It exists under `COLOPHON_UI_REVIEW=1`; rebuild after browser tests before `npm start`.
- **Licences.** Do not bundle a dataset until its licence is confirmed in writing in `public/datasets/README.md`.
- **Never write "fully private", and never "nothing leaves your device" or "files stay on your device" either.** The claim is two sentences: *files you open are read on this device. Your question and the column names are sent when you ask.* The phrase test in §11 fails the build if it drifts.
