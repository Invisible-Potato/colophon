"""Phase 9: asks the held-out questions again with one thing changed, and measures the difference.

    uv run --project harness python harness/experiments.py run                    # asks every setting still missing
    uv run --project harness python harness/experiments.py run --only model-3-1   # one, or several with commas
    uv run --project harness python harness/experiments.py table                  # writes the table to results.json

The settings are declared in harness/experiments.yaml. Each is paired with the published run question by
question, so a difference is about the setting and not about which questions were asked. `run` stops at the
model's quota and picks up where it stopped. `table` refuses unless every setting has finished, so no result
can be left out of the page.
"""

import argparse
import json
import math
import re
import subprocess
import sys
from pathlib import Path

from goldset import ANSWERABLE, ROOT, connect, load_experiments
from run import PUBLIC, RUNS, options_for
from score import paired


def finished(folder: Path) -> dict | None:
    path = folder / "results.json"
    results = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
    return results if results and results["complete"] and not results["subset"] else None


def is_full(meta: dict) -> bool:
    return meta["split"] == "test" and not meta["only"]


def runs_of(setting: str) -> list[Path]:
    """This setting's runs, oldest first, that asked what is declared now."""
    options = options_for(setting)
    folders = sorted(RUNS.glob(f"exp-{setting}-2*"))
    return [f for f in folders if json.loads((f / "settings.json").read_text(encoding="utf-8")) == options
            and is_full(json.loads((f / "meta.json").read_text(encoding="utf-8")))]


def ask(only: set[str] | None, gap_ms: int) -> None:
    asked = [s["id"] for s in load_experiments()["settings"] if "options" in s]
    unknown = (only or set()) - set(asked)
    if unknown:
        raise SystemExit(f"Not a setting to ask: {', '.join(sorted(unknown))}")
    for setting in asked:
        if only and setting not in only:
            continue
        folders = runs_of(setting)
        if any(finished(f) for f in folders):
            print(f"{setting}: already asked")
            continue
        how = ["--resume", str(folders[-1].relative_to(ROOT))] if folders else ["--split", "test", "--setting", setting]
        done = subprocess.run([sys.executable, "harness/run.py", *how, "--gap-ms", str(gap_ms)], cwd=ROOT, stdout=subprocess.DEVNULL)
        if done.returncode == 2:
            raise SystemExit(f"{setting}: stopped at the model's quota. Run this again later to go on.")
        if done.returncode != 0:
            raise SystemExit(f"{setting}: the run failed (exit {done.returncode}). Its answers are kept.")
        print(f"{setting}: asked")


def sign_test(gained: int, lost: int) -> float:
    """Exact two-sided chance of a split at least this uneven, if each changed answer were a coin toss."""
    changed = gained + lost
    tail = sum(math.comb(changed, k) for k in range(max(gained, lost), changed + 1)) / 2**changed
    return min(1.0, 2 * tail)


def compare(before: dict[str, bool], after: dict[str, bool]) -> dict:
    """The setting against the published run, over the same questions."""
    if set(before) != set(after):
        raise SystemExit(f"Not the same questions: {sorted(set(before) ^ set(after))}")
    ids = sorted(before)
    effect, interval = paired([before[i] for i in ids], [after[i] for i in ids])
    gained = [i for i in ids if after[i] and not before[i]]
    lost = [i for i in ids if before[i] and not after[i]]
    return {
        "n": len(ids),
        "passed": sum(after.values()),
        "point": sum(after.values()) / len(ids),
        "effect": effect,
        # Resampling questions that all came out the same can only ever give zero. That is no evidence of a
        # narrow range, so none is claimed.
        "ci": interval if gained or lost else None,
        # With this few questions the resampled range alone is too easily impressed: four answers lost and none
        # gained already clears zero. The page calls a change clear only when this is under 0.05 as well.
        "p": sign_test(len(gained), len(lost)),
        "gained": gained,
        "lost": lost,
    }


def headline(results: dict) -> dict[str, bool]:
    return {r["id"]: r["pass"] for r in results["gold"] if r["condition"] != "raw" and r["type"] in ANSWERABLE}


def from_baseline(results: dict, change: dict) -> dict[str, bool]:
    """What the published run would have scored, read off its own record."""
    if "repairs" in change:
        # Allowing fewer repairs stops a question where it stood: the answers that needed more are lost.
        rows = {r["id"]: r for r in results["gold"] if r["condition"] != "raw" and r["type"] in ANSWERABLE}
        return {i: r["pass"] and r["repairs"] <= change["repairs"] for i, r in rows.items()}
    if change.get("cleaning") == "raw":
        raw = {r["id"]: r["pass"] for r in results["gold"] if r["condition"] == "raw"}
        return {**headline(results), **raw}
    raise SystemExit(f"Unknown change {change}")


def rows_for(results: dict) -> list[dict]:
    declared = load_experiments()
    if results["run_id"] != declared["baseline"]:
        raise SystemExit(f"The published run is {results['run_id']}, and these settings were compared with {declared['baseline']}.")
    before = headline(results)
    start = {"variable": "Starting point", "setting": "The published run", "run_id": results["run_id"], **compare(before, before)}
    rows = [{**start, "effect": None, "ci": None, "p": None}]
    missing = []
    for s in declared["settings"]:
        if "from_baseline" in s:
            after, run_id = from_baseline(results, s["from_baseline"]), results["run_id"]
        else:
            done = [f for f in runs_of(s["id"]) if finished(f)]
            if not done:
                missing.append(s["id"])
                continue
            # The first finished run counts, whatever a later one says, so no result can be picked.
            run = finished(done[0])
            if s["options"].get("model", results["model"]) != run["model"]:
                raise SystemExit(f"{done[0].name} was answered by {run['model']}.")
            after, run_id = headline(run), done[0].name
        rows.append({"variable": s["variable"], "setting": s["setting"], "run_id": run_id, **compare(before, after)})
    if missing:
        raise SystemExit(f"Not every setting has been asked: {', '.join(missing)}")
    return rows


def check() -> None:
    """The declaration is well formed, and its column meanings hold no value from the data (rule 3)."""
    declared = load_experiments()
    ids = [s["id"] for s in declared["settings"]]
    if len(ids) != len(set(ids)):
        raise SystemExit("FAIL two settings share an id")
    for s in declared["settings"]:
        if ("options" in s) == ("from_baseline" in s):
            raise SystemExit(f"FAIL {s['id']} needs either options or from_baseline")
    con = connect()
    columns = [c[0] for c in con.execute("DESCRIBE wfp_food_prices").fetchall()]
    if set(columns) != set(declared["meanings"]):
        raise SystemExit("FAIL the meanings do not cover the table's columns")
    text = "\n".join(declared["meanings"].values())
    texts = [c[0] for c in con.execute("DESCRIBE wfp_food_prices").fetchall() if c[1] == "VARCHAR"]
    values = {str(v).strip() for c in texts for (v,) in con.execute(f'SELECT DISTINCT "{c}" FROM wfp_food_prices WHERE "{c}" IS NOT NULL').fetchall()}
    found = [v for v in values if re.search(rf"(?<![A-Za-z0-9]){re.escape(v)}(?![A-Za-z0-9])", text)]
    if found:
        raise SystemExit(f"FAIL a column meaning holds a value from the data: {found}")
    print(f"OK {len(ids)} settings declared, and no meaning holds any of {len(values)} values")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("what", choices=["check", "run", "table"])
    parser.add_argument("--only", help="comma-separated setting ids, for run")
    parser.add_argument("--gap-ms", type=int, default=4000, help="least time between model calls")
    args = parser.parse_args()
    if args.what == "check":
        check()
    elif args.what == "run":
        check()
        ask(set(args.only.split(",")) if args.only else None, args.gap_ms)
    else:
        results = json.loads(PUBLIC.read_text(encoding="utf-8"))
        results["configs"] = rows_for(results)
        results["config_notes"] = load_experiments().get("notes", [])
        PUBLIC.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8", newline="\n")
        for r in results["configs"]:
            change = "" if r["effect"] is None else f"{r['effect'] * 100:+.1f} {r['ci'] and [round(x * 100, 1) for x in r['ci']]} p={r['p']:.3f} gained {r['gained']} lost {r['lost']}"
            print(f"{r['passed']}/{r['n']}  {r['variable']}: {r['setting']}  {change}")


if __name__ == "__main__":
    main()
