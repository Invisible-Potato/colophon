# TRACKER.md — Colophon

> **Repo path:** `docs/TRACKER.md`
> Status lives here. `STYLE.md` §5 keeps the *composition* decisions per page; `BUILD.md` §23 keeps the build order.
> Canvas: Project-101 — https://claude.ai/artifact/QVNVWk92yTYt2AWGKq73M4
> Last updated: 2026-12-26

---

## Where the project is

**Scope: seven surfaces**, cut from twelve by the owner on 2026-12-26 ("simplify this and make it work"). The five that went were previews with sample content: Reports, OCR Center, Data Sources, Sign in and Settings. Phases 10–12 went with them. Everything left runs on real data.

**Code: phases 0–9 and 13 done. The first published accuracy is 25 of 28 held-out questions, 89% (95% interval 75–100%).**

| | State |
|---|---|
| Surfaces built and working | 7 of 7, both themes, with no-data states |
| Phases complete | 0–9, 13 |
| Phases dropped | 10, 11, 12 |
| Model | `gemini-3.5-flash-lite`, instructions `plan-v3`, since 2026-12-26 |
| Red team | 30 of 30 attacks stopped, 2026-12-28 (`BUILD.md` §10) |
| Deployed | No — it is the next step |

**What is real:** everything on the seven surfaces. DuckDB runs in a browser worker from our own origin, files load and are profiled, six kinds of defect can be fixed and undone, SQL Lab runs through the guard, the Analyst plans, repairs, checks and shows its receipts, two tables join, and Pivot Tables and the Dashboard are built from the loaded columns. The evaluation harness asks the gold questions through the Analyst's own loop. `BUILD.md` §7 and §8 have the proof and its limits.

**What is not:** the deploy, then the comparison and case study (phase 14).

**Phase 13, 2026-12-28:** share links, Markdown export, the red team and the accessibility pass. A link carries no result and no row, and opening one never asks the model (`BUILD.md` §13). The Copy link and Save as Markdown buttons and the opened-link panel are on no board; they use the existing parts.

**The experiments (phase 9), 2026-12-26:** going back to the older instructions, or to the older model, costs 25 points each. Nothing else was shown to matter over 28 questions (`BUILD.md` §14).

**Working end to end on 2026-12-26:** a real question in the app was planned by the new model, run, checked and answered in about 3 seconds, on a new Upstash database. The shared limit held across two local servers: 12 requests at once, 5 let through, 7 refused.

**Instructions improved on 2026-12-26**, on the practice (dev) questions only: 8 of 16 right before, 15 of 16 after, and vague questions now get a question back. Those are tuning figures, not the published accuracy (`BUILD.md` §14).

---

## Surfaces

Seven kept, all real.

| Group | Page | Drawn | Built | Real behaviour |
|---|---|---|---|---|
| Public | Landing | ✅ dark + light | ✅ | Loop replays a cached record — fine as is |
| Public | How often is this right? | ✅ | ✅ | Real: renders `results.json`, or names the missing run (phase 8) |
| Analysis | 1 Dataset | ✅ + empty | ✅ | Load, profile, cleaning, meanings and the second table real (phases 1, 2, 5) |
| Analysis | 2 Analyst | ✅ + empty | ✅ | Asking, repair, the answer card, chips, clarify and two tables real (phases 3–5) |
| Analysis | 3 Dashboard | ✅ + empty | ✅ | Real: figures and charts from the columns, pins that re-run (phase 6) |
| Tools | Pivot Tables | ✅ + empty | ✅ | Real: rows, columns, values, a filter, true totals, drill-down, CSV (phase 6) |
| Tools | SQL Lab | ✅ + empty | ✅ | Real with a loaded file (phase 1) |

---

## Documents

| Doc | State | Owns |
|---|---|---|
| `CLAUDE.md` | ✅ current (2026-12-26) | The agent's entry point: reading order, the twelve rules, prerequisites, services, what was dropped, the open decisions it must not pick |
| `PROJECT.md` | ✅ current | Name, capstone title, purpose, intention, success criteria, scope, the three scope reversals |
| `TRACKER.md` *(this)* | ✅ current | Status and decisions |
| `claude/README.md` | 🔁 covers twelve screens, seven kept | UI brief |
| `STYLE.md` | 🔁 covers twelve, seven kept | Composition, the invariants, twelve spec blocks |
| `BUILD.md` | ✅ revised 2026-12-26 | The implementation spec, cut to seven surfaces. §18, §19, §20 and §22 are stubs |
| `README-06` | 🔁 **one correction due** | Still says the harness pins `duckdb 1.x`; it is `1.4.3` exactly, to match the WASM engine. Otherwise current |
| `tokens.json` | ✅ v3 | Every value. Repo copy at `design/tokens.json`; `design/README.md` maps boards to routes |
| `SECURITY-REVIEW.md` | ✅ covers what is left | The relay, the accounts and the sync store it never saw were dropped. Share links got their own look in phase 13: `BUILD.md` §10 and §13 |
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
- **Scope: seven surfaces** (2026-12-26). Accounts, encrypted sync, OCR, Reports, the database relay, Settings and the user's own model key are dropped. This retires the earlier decisions on passphrase encryption, on keeping the account, on report formats and on the relay. It also removes both parts of the project that needed a second security review.
- **Model: `gemini-3.5-flash-lite`** (2026-12-26), because `gemini-4-hydrogen` timed out and allows 20 requests a day. The test run starts again from zero: one score describes one model.
- **First visit: preload a public sample dataset**, so a visitor can ask immediately. Empty boards remain for a removed or failed dataset. **Landing must not load DuckDB or the sample.** Built 2026-12-02: the bundled WFP file opens on the first workspace visit, the five pages that use data show it instead of sample boards, and a browser test proves Landing fetches none of it.
- **There is nothing to sign in to.** The whole workspace works for anyone who opens it.
- **Deployment after phase 13** (owner's decision). `BUILD.md` §23 carries the risk and recommends one throwaway preview deploy at the end of phase 1 anyway.
- **Self-host DuckDB: the engine files and the `json` and `parquet` extensions** (2026-11-19, confirmed in phase 1). The guard depends on `json_serialize_sql`, and Parquet support is also a separate extension. A security control cannot depend on someone else's uptime, and a third-party request on the page that claims local processing is the wrong look. A browser test confirms no request goes to another host while a file loads.
- **Bundled dataset** (2026-11-21): WFP's *Philippines – Food Prices* from HDX, CC BY-IGO, with UNFPA's 2025 province population (CC BY-IGO) as the second table, names left as published. The published file is clean, so the cleaning band uses a **labelled practice copy** with five reversible defects injected, and reference answers come from the same rows before damage.
- **The test run stays on the free tier** (owner's choice, 2026-11-22), rather than turning billing on. Weekly runs stay off until billing is on: the workflow runs by hand, and the page says so instead of naming a Monday.
- **Phase 5 choices** (2026-11-21): column meanings are suggested by the model from names and types only, on a button press; starter chips are templates built from the columns in the browser; the join key is proposed by comparing values in the browser, with nothing sent.
- **The written answer is composed in the browser** (2026-11-20). Step 6 makes no model call: the sentence is built from the result table, the plan and the checks. A result holds row values, so sending it to be explained would break rule 3. This keeps the central claim free of exceptions and saves one slow request per question.
- **A cleaning fix is a view expression, never an `UPDATE`.**
- **Clay accent, shadows, softer corners, no circled numerals** — system-wide.
- **Four chart slots, not eight.** The old ramp failed the colour-vision checks outright.

## Still open

1. **Size and row limits: decided 2026-12-04, 150 MB and 1,000,000 rows**, from the desktop perf table (`BUILD.md` §16): every budget holds at 1M rows in both formats. The Dataset page shows them from `lib/limits.ts`. A larger file still opens; nothing refuses it yet. Still to do: the Android phone measurement, which could lower them.
2. **Light-mode twins.** Only Landing has a light board, but every built page already works and passes accessibility in both themes — so the question is whether to keep workspace light mode without drawn boards. Leaning keep: it works, and removing it would be work.

---

## Next

1. **Keep the Upstash database alive.** Upstash deletes a free one after 14 days without use, which is what broke the Analyst. Decide before the Deploy step: a small scheduled job that touches it, or a paid plan.
2. **The Deploy step**: set the environment variables on Vercel. The security headers are built (`BUILD.md` §2). On the first deploy, check in the live pages' source that each one carries its list of allowed scripts, and that Vercel sends `Strict-Transport-Security`. The browser tests start their own local server, so they do not check this.
3. **Offer real values when a filter finds nothing.** The model cannot see how a name is written in the data, so a wrong guess gives an empty answer. The browser can look the names up in the tab and offer them, sending none. `BUILD.md` §14 has the case. It changes what the app does, so its score needs new test questions, and those are also what the best combination of settings is waiting for.
4. **The app's daily cap against the provider's.** It allows 25 model requests per visitor a day. The new model's free quota for the whole site is not known yet, only that 24 requests in 4 minutes went through. Decide before the Deploy step: billing with a hard cap, or a site-wide cap that matches.
5. **Rotate the model key and the Upstash token.** Both were pasted into a chat, the key on 2026-11-20 and the new token on 2026-12-26. Do it before the deploy step and before adding it to GitHub for `evaluate.yml`.
6. **One throwaway preview deploy**, still recommended: it tests the worker, the vendored extensions and the function time limit on Vercel.
7. **The Android phone measurement** (`BUILD.md` §16).
8. **The `README-06` correction** above, on its next edit.
