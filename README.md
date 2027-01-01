# Colophon

Ask a question about a dataset in plain English. Get the answer with its receipts: the SQL that produced it, the rows behind each figure, the exact request sent to the model, and the checks that ran.

**Try it: https://colophon-nine.vercel.app** It opens with real food prices from the Philippines, and there is nothing to sign in to.

![Colophon answering a question about garlic prices, with each step it took and a chart](docs/images/answer.png)

Anyone can build an AI that answers questions. This one also tells you how often it is wrong.

## How often is it right?

**25 of 28** held-out questions, or 89% (95% interval 75 to 100%). The [accuracy page](https://colophon-nine.vercel.app/accuracy) lists every question, including the three it got wrong, with the SQL it wrote and the SQL it should have written. It also shows ten experiments that change one thing at a time, and 30 attacks, none of which got through.

[The case study](docs/CASE-STUDY.md) explains how it was built and compares it with Nexora, an open-source tool for the same job, on the same questions.

## What it does

- **Dataset:** opens a CSV, TSV, JSON or Parquet file, finds six kinds of defect, and fixes them in a way you can undo.
- **Analyst:** plans, writes SQL, runs it, repairs its own mistakes at most twice, and shows every step, including the ones that failed.
- **Dashboard and Pivot Tables:** built from the columns of the file you loaded. A pivot cell opens its rows.
- **SQL Lab:** your own SQL, or a query built from your columns, with the same guard the model's SQL goes through.
- **Accuracy:** the measured score, published whether or not it looks good.

## What gets sent

Files you open are read on this device. Your question and the column names are sent when you ask. If a query fails or finds nothing, a second request adds the SQL and the error, or the words it searched for. No row of your data is part of any request, and [a test](lib/agent/payload.test.ts) checks that for every cell of a sample file on every change.

The model runs on Google's free tier, which may use requests to improve its products. The app says so beside the request it shows you.

## How it works

DuckDB runs in your browser, in a worker, from files served by the site itself. The model sees column names and types and returns a plan and one SQL statement. A guard reads that statement's syntax tree and lets through a single read-only `SELECT` on the loaded tables. The browser runs it and writes the answer from the result, so the model never sees the result either.

Next.js, TypeScript, DuckDB-WASM, Vega-Lite and Upstash Redis for the rate limit. The evaluation is Python, on the same DuckDB version as the browser.

## Run it yourself

You need Node 24. The browser tests and the evaluation also need [uv](https://docs.astral.sh/uv/).

```powershell
npm install
npm run dev
```

Everything except asking works without a key. To ask, put these in `.env.local`:

```
MODEL_API_KEY=            # a Google AI Studio key
MODEL_ID=gemini-3.5-flash-lite
DAILY_SALT=               # any long random text
UPSTASH_REDIS_REST_URL=   # a free Upstash database, for the rate limit
UPSTASH_REDIS_REST_TOKEN=
```

The main checks, which run on every push. [The workflow](.github/workflows/ci.yml) has the full list.

```powershell
npx playwright install chromium   # once, for the browser tests
npm run lint
npm run typecheck
npm test
npx playwright test --project=chromium   # GitHub also runs Firefox and WebKit
uv run --project harness python harness/check_gold.py
uv run --project harness python harness/redteam.py check
```

## Where things are

| Folder | What is in it |
|---|---|
| `app/`, `components/` | The pages. They draw and decide nothing |
| `lib/` | All the logic: the engine, the guard, the agent loop, cleaning, charts |
| `harness/` | The questions, the scoring, the experiments, the red team and the comparison |
| `docs/` | [The case study](docs/CASE-STUDY.md), [the full specification](docs/BUILD.md) and [the status](docs/TRACKER.md) |

## Data and credits

- The code is under the [MIT licence](LICENSE). The data is not: it keeps the licences below.
- Prices: World Food Programme, *Philippines – Food Prices*, CC BY-IGO. Population: UNFPA, CC BY-IGO. [Sources, dates and changes](public/datasets/README.md).
- The test that fails the build when the site makes an absolute privacy claim is [Nexora](https://github.com/Ghostiemoh/nexora)'s idea.
- Colophon is a portfolio capstone, not a product for personal data.
