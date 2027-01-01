# TRACKER.md — Colophon

> **Repo path:** `docs/TRACKER.md`
> Status lives here. `STYLE.md` §5 keeps the *composition* decisions per page; `BUILD.md` §23 keeps the build order.
> Canvas: Project-101 — https://claude.ai/artifact/QVNVWk92yTYt2AWGKq73M4
> Last updated: 2027-01-01

---

## Where the project is

**Scope: seven surfaces**, cut from twelve by the owner on 2026-12-26 ("simplify this and make it work"). The five that went were previews with sample content: Reports, OCR Center, Data Sources, Sign in and Settings. Phases 10–12 went with them. Everything left runs on real data.

**Code: every phase that was kept is done. The first published accuracy is 25 of 28 held-out questions, 89% (95% interval 75–100%).**

| | State |
|---|---|
| Surfaces built and working | 7 of 7, both themes, with no-data states |
| Phases complete | 0–9, 13, the deploy, 14 |
| Phases dropped | 10, 11, 12 |
| Model | `gemini-3.5-flash-lite`, instructions `plan-v3`, since 2026-12-26 |
| Red team | 30 of 30 attacks stopped, 2026-12-28 (`BUILD.md` §10) |
| Deployed | Yes, 2026-12-29: https://colophon-nine.vercel.app (`BUILD.md` §23) |

**What is real:** everything on the seven surfaces. DuckDB runs in a browser worker from our own origin, files load and are profiled, six kinds of defect can be fixed and undone, SQL Lab runs through the guard, the Analyst plans, repairs, checks and shows its receipts, two tables join, and Pivot Tables and the Dashboard are built from the loaded columns. The evaluation harness asks the gold questions through the Analyst's own loop. `BUILD.md` §7 and §8 have the proof and its limits.

**The comparison (phase 14), 2026-12-30:** against Nexora's own code on the same questions, 17 of 19 to 16 where both can express the answer: 3 wins, 14 ties, 2 losses, which is a tie. Nexora's request carries five rows of the file and Colophon's carries none. `docs/CASE-STUDY.md`, and `BUILD.md` §14.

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
- **Deployment after phase 13** (owner's decision). Done 2026-12-29. Every push to `main` now deploys to the live site.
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

1. **Keep the Upstash database alive: done 2026-12-29.** A daily Vercel job (owner's decision), run once by hand on the live site, where it wrote to the store. Vercel now calls cron jobs deprecated in favour of Schedules, so it will need moving one day.
2. **Phase 14: done 2026-12-30.** The case study and `README.md` are written in the owner's voice, so the owner should read both before sharing them. **Checked on 2026-12-31:** every figure in both against the records, every link, and the setup steps from a fresh copy with no key. Seven places said more than the records do, or left something out, and were corrected. The case study says that Claude, an AI assistant, helped build this and drafted the questions, by the owner's decision (2026-12-31). **The code is MIT licensed and the repo has its description on GitHub, both by the owner's decision (2026-12-31).** **Still the owner's:** the design links in `BUILD.md`, `CLAUDE.md`, this file and `design/README.md`, which open only for the owner. The site has its own tab icon since 2026-12-31, drawn by `scripts/icon.mjs`. Since 2027-01-01 a link pasted on another site shows a picture with the landing headline and the published score (`BUILD.md` §13).
3. **Offer real names when a search finds nothing: done 2026-12-30** (`BUILD.md` §9). The names are looked up in the tab and never sent. The loop that asks the model did not change, so the published score stands. **How often it helps: measured 2026-12-30, rarely** (`BUILD.md` §9). It repaired a name close to the data's own, and almost no other. **So the model is now asked for other names when none is close** (the owner's choice, 2026-12-30), which sends no value from the data and costs one request. On 79 new questions the right name was offered for 20 of 23 English names, 10 of 19 Philippine ones and 7 of 7 older region names, and nothing false for 16 absent foods. Left as it is: a wrong name spelled like the search is offered and stops the question to the model (3 of 79). The best combination of settings still needs new questions.
4. **The app's daily cap against the provider's: decided 2026-12-28**, stay on the free tier with no billing. 25 model requests per visitor a day, and when the shared quota is used up the Analyst says so.
5. **Keys: replaced for the deploy, 2026-12-29.** Still to do: delete the old model key in Google AI Studio, and add the new one to GitHub for `evaluate.yml`. Vercel keeps the values as Config, which people with access to the project can read; Secret would hide them.
6. **The engine files were checked again on every visit: done 2026-12-30** (`BUILD.md` §8). A browser now keeps them for a year. They were never downloaded twice, so this saves about 0.4 s on a return visit.
7. **The Android phone measurement** (`BUILD.md` §16). The script is ready and rehearsed on a computer; it waits for the owner's phone. The menu that filled the first screen of all five workspace pages at phone size waits behind a button since 2026-12-31, by the owner's decision (`BUILD.md` §16).
8. **Blank areas on the pages: filled 2026-12-31**, by the owner's decision (`BUILD.md` §16).
9. **The `README-06` correction** above, on its next edit.
10. **Firefox and WebKit: done 2027-01-01** (`BUILD.md` §16), by the owner's choice. Every browser test runs in both, on every push. Two small faults were found and fixed. Not covered: Safari itself and a real iPhone.
11. **An answer's SQL cannot be edited and run again**, though `BUILD.md` §12 planned it. The owner has seen this and chose the browsers first.
