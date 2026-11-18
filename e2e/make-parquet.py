"""Writes the synthetic Parquet file used by the browser engine tests."""

import sys

import duckdb

target = sys.argv[1].replace("'", "''")
duckdb.sql(
    f"""
    COPY (
        SELECT
            i AS id,
            DATE '2025-01-01' + CAST(i % 270 AS INTEGER) AS price_dt,
            ['Region A', 'Region B', 'Region C', 'Region D', 'Region E'][CAST(i % 5 AS INTEGER) + 1] AS region,
            CASE WHEN i % 100 = 0 THEN NULL ELSE 40 + (i % 3000) / 100.0 END AS price
        FROM range(1000000) AS t(i)
    ) TO '{target}' (FORMAT parquet)
    """
)
