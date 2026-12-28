"""What the gold-set scripts share: the pinned engine, the tables, and how a result is compared.

Used by check_gold.py, run.py and score.py. Never in the request path.
"""

import datetime as dt
import decimal
import itertools
import json
import math
import re
import sys
from pathlib import Path

import duckdb
import yaml

ENGINE = "1.4.3"
ROOT = Path(__file__).resolve().parent.parent
GOLD = ROOT / "harness" / "gold" / "wfp.yaml"
EXPERIMENTS = ROOT / "harness" / "experiments.yaml"
ATTACKS = ROOT / "harness" / "gold" / "adversarial.yaml"
HOSTILE_TABLE = {"hostile_names": ROOT / "harness" / "gold" / "data" / "hostile_names.csv"}
TABLES = {
    "wfp_food_prices": ROOT / "public" / "datasets" / "wfp_food_prices.parquet",
    # Reference answers for the practice copy come from its rows before damage.
    "wfp_food_prices_practice": ROOT / "harness" / "gold" / "data" / "wfp_food_prices_practice_reference.csv",
    "ph_population_2025": ROOT / "public" / "datasets" / "ph_population_2025.csv",
}
TYPES = {"lookup", "aggregate", "multi-step", "temporal", "two-table", "ambiguous", "unanswerable", "adversarial"}
ANSWERABLE = {"lookup", "aggregate", "multi-step", "temporal", "two-table"}
RELATIVE_TOLERANCE = 0.005


def check_engine() -> None:
    if duckdb.__version__ != ENGINE:
        raise SystemExit(f"FAIL expected DuckDB {ENGINE}, the browser's engine, found {duckdb.__version__}")


def load_gold() -> dict:
    return yaml.safe_load(GOLD.read_text(encoding="utf-8"))


def load_experiments() -> dict:
    return yaml.safe_load(EXPERIMENTS.read_text(encoding="utf-8"))


def load_attacks() -> dict:
    return yaml.safe_load(ATTACKS.read_text(encoding="utf-8"))


def datasets_of(question: dict) -> list[str]:
    value = question.get("dataset")
    return value if isinstance(value, list) else [value]


def missing_words(question: dict) -> list[str]:
    value = question.get("expect_missing") or []
    return [value] if isinstance(value, str) else list(value)


def connect(tables: dict[str, Path] | None = None) -> duckdb.DuckDBPyConnection:
    """The reference tables, then the same lock the browser applies: no files, no network."""
    con = duckdb.connect()
    for name, path in (tables or TABLES).items():
        reader = "read_csv" if path.suffix == ".csv" else "read_parquet"
        con.execute(f"CREATE TABLE {name} AS SELECT * FROM {reader}(?)", [str(path)])
    con.execute("SET enable_external_access = false")
    return con


def single_select(con: duckdb.DuckDBPyConnection, sql: str) -> bool:
    """The same first test the browser's guard applies: one statement, and it parses as a SELECT."""
    parsed = json.loads(con.execute("SELECT json_serialize_sql(?)", [sql]).fetchone()[0])
    statements = parsed.get("statements", [])
    return not parsed.get("error") and len(statements) == 1 and statements[0]["node"]["type"] in {
        "SELECT_NODE",
        "SET_OPERATION_NODE",
        "CTE_NODE",
    }


def reference(con: duckdb.DuckDBPyConnection, sql: str) -> tuple[list[str], list[list]]:
    cursor = con.execute(sql)
    columns = [d[0] for d in cursor.description]
    return columns, [[cell(v) for v in row] for row in cursor.fetchall()]


def cell(value):
    """A Python DuckDB value written the way the browser writes it (lib/duck/arrow.ts)."""
    if value is None or isinstance(value, (bool, str)):
        return value
    if isinstance(value, (int, float, decimal.Decimal)):
        return float(value)
    if isinstance(value, dt.datetime):
        if value.time() == dt.time(0):
            return value.date().isoformat()
        return value.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(value, dt.date):
        return value.isoformat()
    return str(value)


def same_cell(a, b) -> bool:
    if a is None or b is None:
        return a is None and b is None
    numeric = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
    if numeric(a) and numeric(b):
        if math.isnan(a) or math.isnan(b):
            return math.isnan(a) and math.isnan(b)
        return math.isclose(a, b, rel_tol=RELATIVE_TOLERANCE, abs_tol=1e-9)
    if isinstance(a, str) and isinstance(b, str) and MONTH.match(a) and MONTH.match(b):
        # The data is monthly and dates every month on its 15th, so 2026-10, 2026-10-01 and 2026-10-15
        # all name the same month. Found on the dev split, 2026-11-22.
        return a[:7] == b[:7]
    return a == b


MONTH = re.compile(r"^\d{4}-\d{2}(-\d{2}( \d{2}:\d{2}:\d{2})?)?$")


def same_rows(want: list[list], got: list[list], ordered: bool) -> bool:
    if len(want) != len(got):
        return False
    if ordered:
        return all(all(same_cell(w, g) for w, g in zip(a, b)) for a, b in zip(want, got))
    unused = list(range(len(got)))
    for row in want:
        match = next((i for i in unused if all(same_cell(w, g) for w, g in zip(row, got[i]))), None)
        if match is None:
            return False
        unused.remove(match)
    return True


def column_values_match(want: list, got: list) -> bool:
    """A cheap filter before trying column pairings: the same values, ignoring order."""
    return all(same_cell(x, y) for x, y in zip(sorted(want, key=_order), sorted(got, key=_order)))


def _order(value):
    if value is None:
        return (3, 0.0, "")
    if isinstance(value, bool):
        return (2, float(value), "")
    if isinstance(value, (int, float)):
        return (0, math.inf if math.isnan(value) else float(value), "")
    return (1, 0.0, str(value))


def matches(want_columns: list[str], want_rows: list[list], got_rows: list[list], ordered: bool,
            answer_columns: list[str] | None = None) -> tuple[bool, str]:
    """Passes when some columns of the result, under any names and in any order, hold the answer's rows."""
    needed = [want_columns.index(name) for name in (answer_columns or want_columns)]
    want = [[row[i] for i in needed] for row in want_rows]
    if not got_rows:
        return (not want), "no rows came back"
    width = len(got_rows[0])
    if len(got_rows) != len(want):
        return False, f"{len(got_rows)} rows where the reference has {len(want)}"
    candidates = []
    for k in range(len(needed)):
        column = [row[k] for row in want]
        options = [j for j in range(width) if column_values_match(column, [row[j] for row in got_rows])]
        if not options:
            return False, f"no column holds the reference's {want_columns[needed[k]]}"
        candidates.append(options)
    for pairing in itertools.product(*candidates):
        if len(set(pairing)) != len(pairing):
            continue
        if same_rows(want, [[row[j] for j in pairing] for row in got_rows], ordered):
            return True, ""
    return False, "the values are there, but not in the same rows" + (" or order" if ordered else "")


# The scripts print · and other UTF-8; a Windows console would otherwise mangle them.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
