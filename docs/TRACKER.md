# TRACKER.md — Colophon

> **Repo path:** `docs/TRACKER.md`
> Status lives here. `STYLE.md` §5 keeps the *composition* decisions per page; `BUILD.md` §23 keeps the build order.
> Canvas: Project-101 — https://claude.ai/artifact/QVNVWk92yTYt2AWGKq73M4
> Last updated: 2026-11-22

---

## Where the project is

**Design: complete.** Twelve surfaces, 23 boards, every no-data state.

**Docs: current.** All seven rewritten or revised; `CLAUDE.md` is the coding agent's entry point and lives at the repo root.

**Code: phases 0–7 and a frontend stage done. Phase 8 built, its first test run in progress.**

| | State |
|---|---|
| Surfaces drawn | 12 of 12 |
| Screens built on real tokens | 22 boards, both themes, with no-data states |
| Phases complete | 0–7, plus the frontend stage |
| Deployed | No — deliberately after phase 13 |

**What is real:** the token pipeline, the theme, the workspace frame, the shared components, the account form's client-side validation, **DuckDB in a browser worker served from our own origin, real file loading and profiling on Dataset, real queries in SQL Lab, the SQL guard, the cleaning engine with undo and replayable recipes, and the Analyst's agent loop: a rate-limited model call, the guard, up to two repairs, and a Sent tab showing the exact bytes, and the answer card: a sentence written in the browser, figures that open their rows, checks, a chart and five receipt tabs, plus clarify and unanswerable paths that re-ask, starter chips, confirmed column meanings and a second table joined on a proposed key, and Pivot Tables and a Dashboard built from the loaded columns, with pins that re-run, and the evaluation harness: the gold questions asked through the Analyst's own loop and scored on the same engine**, tested under Node and in a real browser. A generated 1M-row Parquet file was ready in about 2.4 s including the defect checks, with a longest main-thread gap of 30 ms and a full group-by in 134–166 ms. `BUILD.md` §7 and §8 have the proof and its limits.

**What is not:** a published test run (in progress, quota-bound), the experiments (phase 9), Reports and OCR (phase 11), and nothing syncs. Reports, OCR, Data Sources and Settings still show labelled sample content, and say so when a file is loaded. Controls that need a backend say so when pressed.

---

## Surfaces

All twelve drawn; all 22 screen boards built as frontend. Behaviour arrives per phase.

| Group | Page | Drawn | Built | Real behaviour |
|---|---|---|---|---|
| Public | Landing | ✅ dark + light | ✅ | Loop replays a cached record — fine as is |
| Public | Sign in / Create account | ✅ | ✅ 3 steps | Phase 10 |
| Public | How often is this right? | ✅ | ✅ | Real: renders `results.json`, or names the missing run (phase 8) |
| Analysis | 1 Dataset | ✅ + empty | ✅ | Load, profile, cleaning, meanings and the second table real (phases 1, 2, 5) |
| Analysis | 2 Analyst | ✅ + empty | ✅ | Asking, repair, the answer card, chips, clarify and two tables real (phases 3–5) |
| Analysis | 3 Dashboard | ✅ + empty | ✅ | Real: figures and charts from the columns, pins that re-run (phase 6) |
| Analysis | 4 Reports | ✅ + empty | ✅ | Phase 11 |
| Tools | Pivot Tables | ✅ + empty | ✅ | Real: rows, columns, values, a filter, true totals, drill-down, CSV (phase 6) |
| Tools | SQL Lab | ✅ + empty | ✅ | Real with a loaded file (phase 1) |
| Tools | OCR Center | ✅ + start | ✅ | Phase 11 |
| Tools | Data Sources | ✅ + start | ✅ | Phase 12 |
| Account | Settings | ✅ in + out | ✅ | Phase 10 |

---

## Documents

| Doc | State | Owns |
|---|---|---|
| `CLAUDE.md` | ✅ current (owner-revised 2026-11-19) | The agent's entry point: reading order, the twelve rules, prerequisites, services, the dangerous subsystems, the open decisions it must not pick |
| `PROJECT.md` | ✅ current | Name, capstone title, purpose, intention, success criteria, scope, the three scope reversals |
| `TRACKER.md` *(this)* | ✅ current | Status and decisions |
| `claude/README.md` | ✅ current | UI brief — all twelve screens |
| `STYLE.md` | ✅ current | Composition, the invariants, twelve spec blocks |
| `BUILD.md` | ✅ revised 2026-11-19 | **Versions are now as-built.** Adds the phase-1 extension blocker, the engine-specific guard findings, passphrase-only sync, the Deploy step |
| `README-06` | 🔁 **one correction due** | Still says the harness pins `duckdb 1.x`; it is `1.4.3` exactly, to match the WASM engine. Otherwise current |
| `tokens.json` | ✅ v3 | Every value. Repo copy at `design/tokens.json`; `design/README.md` maps boards to routes |
| `SECURITY-REVIEW.md` | 🔁 **stale** | Predates the relay, the account and the sync store. Second pass needed before phase 12 |
| `reference-audit.md` | ✅ closed 2026-11-15 | What the reference actually does, from its source |
| `design-system.md` | Retired | A pointer, kept as a cautionary example |

---

## Corrections made on 2026-11-19

The build met reality and three documented versions were wrong. Fixed in `BUILD.md` §2:

| Thing | Docs said | Reality |
|---|---|---|
| `@duckdb/duckdb-wasm` | `2.0.0` | **`1.32.0` exact (engine 1.4.3)** — there is no 2.x on npm |
| `zod` | `3.x` | **`^4.6.7`** — 3.x has an open advisory |
| Node | 22 | **24**, pinned via `engines` and `.nvmrc` |
| `next` | `16.4.3` | `16.4.6`, with `eslint-config-next` matched |
| `apache-arrow` | "duckdb's peer" | `^17`, explicitly |

**Two findings from the build worth keeping.** The harness now pins Python `duckdb==1.4.3` so the published accuracy describes the engine users actually run — nobody would have caught that later. And `@duckdb/duckdb-wasm` had two briefly-compromised versions in 2025 (fixed in 1.30.0), which is the argument for `--save-exact` plus a committed lockfile.

---

## Decided

- **Analyst sits at 2 in the numbered flow**, Pivot Tables under Tools.
- **Encryption: a passphrase, with no unencrypted fallback** (2026-11-19). Derived in the browser, never sent or stored. Email and Google accounts both set one. No passphrase means sync stays off. A lost passphrase means the synced work is gone, including for us, and the UI says so before it is set.
- **First visit: preload a public sample dataset**, so a visitor can ask immediately. Empty boards remain for a removed or failed dataset. **Landing must not load DuckDB or the sample.** Built 2026-12-02: the bundled WFP file opens on the first workspace visit, the five pages that use data show it instead of sample boards, and a browser test proves Landing fetches none of it.
- **The account stays, with server sync.** Questioned 2026-11-18 after the free-tier findings and held: the original intent is a product with users, and the sync design is itself evidence of judgment.
- **Signed out works completely** — differentiator 4, and what keeps the demo alive when a free database naps. An auth check in front of the workspace would break both.
- **Frontend before behaviour** (owner's decision). Standing hazard: sample content must stay visibly sample, and every sample figure must be replaced before the Deploy step.
- **Deployment after phase 13** (owner's decision). `BUILD.md` §23 carries the risk and recommends one throwaway preview deploy at the end of phase 1 anyway.
- **Self-host DuckDB: the engine files and the `json` and `parquet` extensions** (2026-11-19, confirmed in phase 1). The guard depends on `json_serialize_sql`, and Parquet support is also a separate extension. A security control cannot depend on someone else's uptime, and a third-party request on the page that claims local processing is the wrong look. A browser test confirms no request goes to another host while a file loads.
- **Bundled dataset** (2026-11-21): WFP's *Philippines – Food Prices* from HDX, CC BY-IGO, with UNFPA's 2025 province population (CC BY-IGO) as the second table, names left as published. The published file is clean, so the cleaning band uses a **labelled practice copy** with five reversible defects injected, and reference answers come from the same rows before damage.
- **The first test run is resumed over three or four days** (owner's choice, 2026-11-22), rather than turning billing on. The free tier allows this model 20 requests a day, shared with the app's own `/api/ask`. Weekly runs stay off until billing is on: the workflow runs by hand, and the page says runs are by hand instead of naming a Monday.
- **Phase 5 choices** (2026-11-21): column meanings are suggested by the model from names and types only, on a button press; starter chips are templates built from the columns in the browser; the join key is proposed by comparing values in the browser, with nothing sent.
- **The written answer is composed in the browser** (2026-11-20). Step 6 makes no model call: the sentence is built from the result table, the plan and the checks. A result holds row values, so sending it to be explained would break rule 3. This keeps the central claim free of exceptions and saves one slow request per question.
- **A cleaning fix is a view expression, never an `UPDATE`.**
- **Clay accent, shadows, softer corners, no circled numerals** — system-wide.
- **Four chart slots, not eight.** The old ramp failed the colour-vision checks outright.
- **Data Sources ships as a one-time relay**, reversing a permanent refusal. The claim is now two sentences.

## Still open

1. **Report formats.** PDF + Word + Markdown are all drawn and all appear in the Reports preview; Markdown alone is far less to build. Decide before phase 11.
2. **Size and row limits.** `[SIZE LIMIT]` / `[ROW LIMIT]` stay placeholders until the perf table measures them. Deliberate.
3. **Light-mode twins.** Only Landing has a light board, but every built page already works and passes accessibility in both themes — so the question is whether to keep workspace light mode without drawn boards. Leaning keep: it works, and removing it would be work.

---

## Next

1. **Finish phase 8**: run `./scripts/eval.ps1` once a day after midnight Pacific until the test run finishes, then commit `public/results.json`. Asking in the app on those days spends the same 20 requests.
2. **The app's daily cap is above the provider's.** It allows 25 questions per visitor a day; the free tier allows 20 requests a day for the whole site, and a question can take three. Decide before the Deploy step: billing with a hard cap, or a site-wide cap that matches.
3. **Rotate the model key and the Upstash token.** Both were pasted into a chat on 2026-11-20. Neither can bill while billing is off, but replace them before the deploy step, and before adding the key to GitHub for `evaluate.yml`.
4. **One throwaway preview deploy**, still recommended. It should now also confirm that a model request, which can take over a minute on the free tier, fits Vercel's function time limit.
5. **A second security review** covering the relay, the account and the sync store, before phase 12.
6. **The `README-06` correction** above, on its next edit.
7. **Report formats**, before phase 11 scopes itself.
