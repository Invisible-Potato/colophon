"""Builds the bundled datasets from the published CSVs. Deterministic: the same input gives the same files.

    uv run --project harness python harness/datasets.py path/to/wfp_food_prices_phl.csv [path/to/phl_admpop_adm2_2025_v2.csv]

Writes three files, and a fourth when the population CSV is given:

- public/datasets/wfp_food_prices.parquet
      The published data, unchanged, as Parquet. This is what the workspace preloads.
- public/datasets/wfp_food_prices_practice.csv
      A labelled practice copy: per-kilogram rows from Region III in 2024, with defects injected on
      purpose so the cleaning engine has something real to undo. See INJECTED below.
- harness/gold/data/wfp_food_prices_practice_reference.csv
      The same rows before any defect was injected. Reference answers for the cleaning questions are
      computed on this, so a cleaned answer only counts as right if cleaning truly restores the data.
- public/datasets/ph_population_2025.csv
      UNFPA's 2025 province population projections, copied byte for byte. Its province names are left as
      published, so six of the price data's provinces do not match one, and a join says so.

Only defects that cleaning can fully undo are injected. A placeholder such as "NA" would destroy the
value under it, so no cleaning could recover the right answer, and none is injected.
"""

import hashlib
import sys
from pathlib import Path

import duckdb

ENGINE = "1.4.3"
ROOT = Path(__file__).resolve().parent.parent
DATASETS = ROOT / "public" / "datasets"
REFERENCE = ROOT / "harness" / "gold" / "data"

PRACTICE_SLICE = "admin1 = 'Region III' AND year(date) = 2024 AND unit = 'KG'"
ORDER = "date, admin2, market, commodity, pricetype, priceflag, price"

# Every rule keys off a row's position in a fixed order, so the injection is the same every run.
INJECTED = {
    "date-format": "every 7th row's date written as dd/mm/yyyy instead of yyyy-mm-dd",
    "case-variants": "every 11th row's unit written as kg, and every 13th as Kg, instead of KG",
    "trailing-space": "every 9th row's province (admin2) followed by a space",
    "numeric-as-text": "price stored as text, with prices of 1,000 or more written with a thousands separator",
    "totals-row": "one row appended whose region is TOTAL and whose price is the sum of all the others",
}


def quote(path: Path) -> str:
    return str(path).replace("'", "''")


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def copy_population(source: str) -> None:
    target = DATASETS / "ph_population_2025.csv"
    target.write_bytes(Path(source).read_bytes())
    rows = duckdb.sql(f"SELECT count(*) FROM read_csv('{quote(target)}')").fetchone()[0]
    print(f"population {target.name}: {rows} rows, sha256 {sha256(target)} (copied unchanged)")


def main(source: str) -> None:
    if duckdb.__version__ != ENGINE:
        sys.exit(f"Expected DuckDB {ENGINE} to match the browser engine, found {duckdb.__version__}.")
    DATASETS.mkdir(parents=True, exist_ok=True)
    REFERENCE.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    con.execute(f"CREATE TABLE wfp AS SELECT * FROM read_csv('{quote(Path(source))}')")

    bundled = DATASETS / "wfp_food_prices.parquet"
    con.execute(f"COPY (SELECT * FROM wfp ORDER BY {ORDER}, market_id) TO '{quote(bundled)}' (FORMAT parquet, COMPRESSION zstd)")

    con.execute(f"CREATE TABLE slice AS SELECT * FROM wfp WHERE {PRACTICE_SLICE} ORDER BY {ORDER}")
    reference = REFERENCE / "wfp_food_prices_practice_reference.csv"
    con.execute(f"COPY slice TO '{quote(reference)}' (HEADER)")

    columns = [name for name, *_ in con.execute("DESCRIBE slice").fetchall()]
    rendered = {name: f"CAST({name} AS VARCHAR)" for name in columns}
    rendered["date"] = "CASE WHEN rn % 7 = 0 THEN strftime(date, '%d/%m/%Y') ELSE strftime(date, '%Y-%m-%d') END"
    rendered["unit"] = "CASE WHEN rn % 11 = 0 THEN 'kg' WHEN rn % 13 = 0 THEN 'Kg' ELSE unit END"
    rendered["admin2"] = "CASE WHEN rn % 9 = 0 THEN admin2 || ' ' ELSE admin2 END"
    rendered["price"] = "CASE WHEN price >= 1000 THEN format('{:,.2f}', price) ELSE CAST(price AS VARCHAR) END"
    damaged = ", ".join(f"{rendered[name]} AS {name}" for name in columns)

    total = {name: "NULL" for name in columns}
    total["admin1"] = "'TOTAL'"
    total["price"] = "(SELECT format('{:,.2f}', sum(price)) FROM slice)"
    total_row = ", ".join(f"{total[name]} AS {name}" for name in columns)

    practice = DATASETS / "wfp_food_prices_practice.csv"
    con.execute(
        f"""COPY (
          SELECT {damaged} FROM (SELECT *, row_number() OVER (ORDER BY {ORDER}) AS rn FROM slice)
          UNION ALL SELECT {total_row}
        ) TO '{quote(practice)}' (HEADER)"""
    )

    counts = con.execute(
        f"""SELECT count(*), count(*) FILTER (WHERE rn % 7 = 0), count(*) FILTER (WHERE rn % 11 = 0 OR (rn % 11 <> 0 AND rn % 13 = 0)),
             count(*) FILTER (WHERE rn % 9 = 0), count(*) FILTER (WHERE price >= 1000)
           FROM (SELECT *, row_number() OVER (ORDER BY {ORDER}) AS rn FROM slice)"""
    ).fetchone()
    print(f"bundled   {bundled.name}: {con.execute('SELECT count(*) FROM wfp').fetchone()[0]} rows, sha256 {sha256(bundled)}")
    print(f"practice  {practice.name}: {counts[0]} rows + 1 total row, sha256 {sha256(practice)}")
    print(f"reference {reference.name}: {counts[0]} rows, sha256 {sha256(reference)}")
    print(f"injected: {counts[1]} dd/mm/yyyy dates, {counts[2]} kg/Kg units, {counts[3]} padded provinces, "
          f"{counts[4]} prices with separators, 1 total row")
    print(f"source    sha256 {sha256(Path(source))}")


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    main(sys.argv[1])
    if len(sys.argv) == 3:
        copy_population(sys.argv[2])
