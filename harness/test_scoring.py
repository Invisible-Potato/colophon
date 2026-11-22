"""Checks the comparison every published figure rests on. In CI, beside check_gold.py.

    uv run --project harness python harness/test_scoring.py
"""

import datetime as dt
import decimal

from goldset import cell, matches
from score import ci, paired


def check(name: str, condition: bool) -> None:
    if not condition:
        raise SystemExit(f"FAIL {name}")
    print(f"  ok  {name}")


def main() -> None:
    cols = ["province", "average_price"]
    want = [["Bulacan", 45.0], ["Pampanga", 47.5]]

    check("same rows, other order", matches(cols, want, [["Pampanga", 47.5], ["Bulacan", 45.0]], False)[0])
    check("columns renamed and swapped", matches(cols, want, [[47.5, "Pampanga"], [45.0, "Bulacan"]], False)[0])
    check("an extra column never fails it", matches(cols, want, [["Bulacan", 45.0, 12], ["Pampanga", 47.5, 9]], False)[0])
    check("within 0.5%", matches(cols, want, [["Bulacan", 45.2], ["Pampanga", 47.3]], False)[0])
    check("beyond 0.5% fails", not matches(cols, want, [["Bulacan", 45.4], ["Pampanga", 47.5]], False)[0])
    check("a missing row fails", not matches(cols, want, [["Bulacan", 45.0]], False)[0])
    check("an extra row fails", not matches(cols, want, want + [["Tarlac", 44.0]], False)[0])
    check("values in the wrong rows fail", not matches(cols, want, [["Bulacan", 47.5], ["Pampanga", 45.0]], False)[0])
    check("a padded name is a different name", not matches(cols, want, [["Bulacan ", 45.0], ["Pampanga", 47.5]], False)[0])
    check("order counts when asked for", not matches(cols, want, [["Pampanga", 47.5], ["Bulacan", 45.0]], True)[0])
    check("in order when asked for", matches(cols, want, want, True)[0])
    check("answer columns alone suffice", matches(cols, [["Bulacan", 45.0]], [["Bulacan"]], False, ["province"])[0])
    check("without them, the figure is needed", not matches(cols, [["Bulacan", 45.0]], [["Bulacan"]], False)[0])
    check("nulls match nulls only", matches(["m", "c"], [["2025-01-15", None]], [["2025-01-15", None]], False)[0])
    check("a null is not zero", not matches(["m", "c"], [["2025-01-15", None]], [["2025-01-15", 0]], False)[0])

    check("a month matches its date", matches(["m"], [["2026-10-15"]], [["2026-10"]], False)[0])
    check("a first-of-month date matches", matches(["m"], [["2026-10-15"]], [["2026-10-01"]], False)[0])
    check("another month does not", not matches(["m"], [["2026-10-15"]], [["2026-09-15"]], False)[0])
    check("dates written as the browser writes them", cell(dt.date(2026, 10, 15)) == "2026-10-15")
    check("midnight timestamps read as dates", cell(dt.datetime(2026, 10, 15)) == "2026-10-15")
    check("decimals and integers as numbers", cell(decimal.Decimal("1.25")) == 1.25 and cell(3) == 3.0)

    point, interval = ci([True, True, False, True])
    check("bootstrap point is the mean", point == 0.75 and interval[0] <= 0.75 <= interval[1])
    effect, _ = paired([False, False, True], [True, True, True])
    check("paired effect is cleaned minus raw", abs(effect - 2 / 3) < 1e-9)
    print("OK scoring")


if __name__ == "__main__":
    main()
