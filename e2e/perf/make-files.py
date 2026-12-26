"""Writes WFP-shaped files of a given row count for the size and row limit measurements.

Usage: make-files.py <folder> <format> <rows> [<rows> ...]   (format: csv or parquet)

Each file repeats the bundled WFP rows with each copy's market names suffixed and prices nudged by up to
10%, so the copies do not compress or deduplicate away the way identical rows would. A file that already
exists is kept.
"""

import os
import sys

import duckdb

SOURCE = "public/datasets/wfp_food_prices.parquet"


def label(rows: int) -> str:
    if rows % 1_000_000 == 0:
        return f"{rows // 1_000_000}m"
    if rows % 1_000 == 0:
        return f"{rows // 1_000}k"
    return str(rows)


def main() -> None:
    folder, fmt, *counts = sys.argv[1:]
    if fmt not in ("csv", "parquet"):
        raise SystemExit("format must be csv or parquet")
    os.makedirs(folder, exist_ok=True)
    con = duckdb.connect()
    base = con.sql(f"SELECT count(*) FROM '{SOURCE}'").fetchone()[0]
    con.sql(f"CREATE TABLE wfp AS SELECT row_number() OVER () AS n, * FROM '{SOURCE}'")
    for rows in map(int, counts):
        target = os.path.join(folder, f"prices-{label(rows)}.{fmt}")
        if os.path.exists(target):
            print(f"kept {target}")
            continue
        copies = -(-rows // base)
        options = "FORMAT parquet" if fmt == "parquet" else "FORMAT csv, HEADER"
        con.sql(
            f"""
            COPY (
                SELECT
                    date,
                    admin1,
                    admin2,
                    CASE WHEN k = 0 THEN market ELSE market || ' ' || k END AS market,
                    market_id + k * 100000 AS market_id,
                    latitude,
                    longitude,
                    category,
                    commodity,
                    commodity_id,
                    unit,
                    priceflag,
                    pricetype,
                    currency,
                    round(price * (1 + (CAST(hash(n, k) % 2001 AS INTEGER) - 1000) / 10000.0), 2) AS price,
                    round(usdprice * (1 + (CAST(hash(n, k) % 2001 AS INTEGER) - 1000) / 10000.0), 2) AS usdprice
                FROM range({copies}) AS r(k), wfp
                ORDER BY k, n
                LIMIT {rows}
            ) TO '{target.replace("'", "''")}' ({options})
            """
        )
        print(f"wrote {target} ({os.path.getsize(target):,} bytes)")


if __name__ == "__main__":
    main()
