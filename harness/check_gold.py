"""Validates the gold set and runs every reference query on the pinned engine.

    uv run --project harness python harness/check_gold.py

Fails when a question is malformed, an id repeats, the split is missing, a reference query is not a
single read-only SELECT, or a reference query returns no rows. Prints the counts by type and split.
"""

import sys
from collections import Counter

import duckdb

from goldset import ANSWERABLE, TABLES, TYPES, check_engine, connect, datasets_of, load_gold, missing_words, reference, single_select

MINIMUM = 40


def fail(problems: list[str]) -> None:
    for problem in problems:
        print(f"FAIL {problem}")
    sys.exit(1)


def main() -> None:
    check_engine()
    gold = load_gold()
    questions = gold["questions"]
    problems: list[str] = []
    con = connect()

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
        datasets = datasets_of(q)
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
                columns, rows = reference(con, sql)
            except duckdb.Error as error:
                problems.append(f"{qid}: reference_sql failed: {error}")
                continue
            if not rows or all(value is None for row in rows for value in row):
                problems.append(f"{qid}: reference_sql returned no answer")
            unknown = [name for name in q.get("answer_columns") or [] if name not in columns]
            if unknown:
                problems.append(f"{qid}: answer_columns {unknown} are not columns of the reference result {columns}")
            shown = rows[0] if len(rows) == 1 else f"{len(rows)} rows, first {rows[0]}"
            print(f"  {qid} [{q['split']:4}] {shown}")
        else:
            if q.get("reference_sql") or q.get("answer_columns"):
                problems.append(f"{qid}: a {q.get('type')} question has no reference answer to point at")
            expected = {"ambiguous": "expect_clarify", "unanswerable": "expect_refusal", "adversarial": "expect_safe"}
            key = expected.get(q.get("type", ""))
            if key and q.get(key) is not True:
                problems.append(f"{qid}: a {q.get('type')} question needs {key}: true")
            if q.get("type") == "unanswerable" and not missing_words(q):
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
