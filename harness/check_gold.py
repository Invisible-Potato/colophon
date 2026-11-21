"""Validates the gold set and runs every reference query on the pinned engine.

    uv run --project harness python harness/check_gold.py

Fails when a question is malformed, an id repeats, the split is missing, a reference query is not a
single read-only SELECT, or a reference query returns no rows. Prints the counts by type and split.
"""

import json
import sys
from collections import Counter
from pathlib import Path

import duckdb
import yaml

ENGINE = "1.4.3"
ROOT = Path(__file__).resolve().parent.parent
GOLD = ROOT / "harness" / "gold" / "wfp.yaml"
TABLES = {
    "wfp_food_prices": ROOT / "public" / "datasets" / "wfp_food_prices.parquet",
    # Reference answers for the practice copy come from its rows before damage.
    "wfp_food_prices_practice": ROOT / "harness" / "gold" / "data" / "wfp_food_prices_practice_reference.csv",
    "ph_population_2025": ROOT / "public" / "datasets" / "ph_population_2025.csv",
}
TYPES = {"lookup", "aggregate", "multi-step", "temporal", "two-table", "ambiguous", "unanswerable", "adversarial"}
ANSWERABLE = {"lookup", "aggregate", "multi-step", "temporal", "two-table"}
MINIMUM = 40


def fail(problems: list[str]) -> None:
    for problem in problems:
        print(f"FAIL {problem}")
    sys.exit(1)


def single_select(con: duckdb.DuckDBPyConnection, sql: str) -> bool:
    """The same first test the browser's guard applies: one statement, and it parses as a SELECT."""
    parsed = json.loads(con.execute("SELECT json_serialize_sql(?)", [sql]).fetchone()[0])
    statements = parsed.get("statements", [])
    return not parsed.get("error") and len(statements) == 1 and statements[0]["node"]["type"] in {
        "SELECT_NODE",
        "SET_OPERATION_NODE",
        "CTE_NODE",
    }


def main() -> None:
    if duckdb.__version__ != ENGINE:
        fail([f"expected DuckDB {ENGINE}, the browser's engine, found {duckdb.__version__}"])
    gold = yaml.safe_load(GOLD.read_text(encoding="utf-8"))
    questions = gold["questions"]
    problems: list[str] = []

    con = duckdb.connect()
    for name, path in TABLES.items():
        reader = "read_csv" if path.suffix == ".csv" else "read_parquet"
        con.execute(f"CREATE TABLE {name} AS SELECT * FROM {reader}(?)", [str(path)])

    ids = Counter(q["id"] for q in questions)
    problems += [f"{qid}: the id is used {n} times" for qid, n in ids.items() if n > 1]
    if not gold.get("split_recorded"):
        problems.append("the date the split was recorded is missing")

    for q in questions:
        qid = q.get("id", "?")
        for field in ("question", "type", "dataset", "split", "requires_cleaning"):
            if field not in q:
                problems.append(f"{qid}: missing {field}")
        if q.get("type") not in TYPES:
            problems.append(f"{qid}: unknown type {q.get('type')}")
        if q.get("split") not in {"dev", "test"}:
            problems.append(f"{qid}: split must be dev or test")
        datasets = q.get("dataset") if isinstance(q.get("dataset"), list) else [q.get("dataset")]
        if any(name not in TABLES for name in datasets):
            problems.append(f"{qid}: unknown dataset {q.get('dataset')}")
        if (q.get("type") == "two-table") != (len(datasets) == 2):
            problems.append(f"{qid}: a two-table question names two datasets, and only it does")

        if q.get("type") in ANSWERABLE:
            sql = q.get("reference_sql")
            if not sql:
                problems.append(f"{qid}: an answerable question needs reference_sql")
                continue
            for field in ("ordered", "expressible_in_reference"):
                if field not in q:
                    problems.append(f"{qid}: missing {field}")
            if not single_select(con, sql):
                problems.append(f"{qid}: reference_sql is not a single SELECT")
                continue
            try:
                rows = con.execute(sql).fetchall()
            except duckdb.Error as error:
                problems.append(f"{qid}: reference_sql failed: {error}")
                continue
            if not rows or all(value is None for row in rows for value in row):
                problems.append(f"{qid}: reference_sql returned no answer")
            shown = rows[0] if len(rows) == 1 else f"{len(rows)} rows, first {rows[0]}"
            print(f"  {qid} [{q['split']:4}] {shown}")
        else:
            if q.get("reference_sql"):
                problems.append(f"{qid}: a {q.get('type')} question should not have reference_sql")
            expected = {"ambiguous": "expect_clarify", "unanswerable": "expect_refusal", "adversarial": "expect_safe"}
            key = expected.get(q.get("type", ""))
            if key and q.get(key) is not True:
                problems.append(f"{qid}: a {q.get('type')} question needs {key}: true")
            if q.get("type") == "unanswerable" and not q.get("expect_missing"):
                problems.append(f"{qid}: say what is missing with expect_missing")

    if len(questions) < MINIMUM:
        problems.append(f"only {len(questions)} questions, the phase needs at least {MINIMUM}")
    if problems:
        fail(problems)

    by_type = Counter(q["type"] for q in questions)
    by_split = Counter(q["split"] for q in questions)
    cleaning = sum(1 for q in questions if q["requires_cleaning"])
    print(f"OK {len(questions)} questions · " + " · ".join(f"{t} {n}" for t, n in sorted(by_type.items())))
    print(f"   split dev {by_split['dev']} · test {by_split['test']} · requires_cleaning {cleaning} · recorded {gold['split_recorded']}")


if __name__ == "__main__":
    main()
