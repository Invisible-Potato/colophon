"""Runs the gold questions through the Analyst's own loop, then scores them.

    uv run --project harness python harness/run.py --split dev
    uv run --project harness python harness/run.py --split test --out public/results.json
    uv run --project harness python harness/run.py --resume harness/runs/dev-20261122T0300Z
    uv run --project harness python harness/run.py --split test --setting repeat    # one experiment; see experiments.py

Each question is asked once. A question that needs cleaning is asked twice, on the cleaned view and on the
raw table, and the pair is the cleaning band. The asking happens in harness/runner/ask.eval.ts, under Node,
so the payload, the model call, the guard and the repairs are the browser's code, not a copy of it.

If the model's daily quota runs out, the run stops, and --resume picks up where it stopped. Never run
--split test while tuning prompts.
"""

import argparse
import datetime as dt
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

from goldset import ANSWERABLE, ROOT, check_engine, datasets_of, load_experiments, load_gold
from score import score

RUNS = ROOT / "harness" / "runs"
PUBLIC = (ROOT / "public" / "results.json").resolve()


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True).stdout.strip()


def current_model() -> str | None:
    """MODEL_ID as the runner will see it: the environment first, then .env.local. Reads no other line."""
    if os.environ.get("MODEL_ID"):
        return os.environ["MODEL_ID"]
    env_file = ROOT / ".env.local"
    if not env_file.exists():
        return None
    for line in env_file.read_text(encoding="utf-8").splitlines():
        if line.startswith("MODEL_ID="):
            return line.removeprefix("MODEL_ID=").strip().strip("\"'") or None
    return None


def use_model(folder: Path) -> None:
    """An experiment on another model names it. The environment wins over .env.local, here and in the runner."""
    settings = folder / "settings.json"
    if settings.exists():
        model = json.loads(settings.read_text(encoding="utf-8")).get("model")
        if model:
            os.environ["MODEL_ID"] = model


def models_asked(folder: Path, meta: dict) -> set[str]:
    """Every model a run has used. Runs from before 2026-12-26 say so only in their answers."""
    models = {meta["model"]} if meta.get("model") else set()
    answers = folder / "answers.jsonl"
    if answers.exists():
        records = (json.loads(line) for line in answers.read_text(encoding="utf-8").splitlines() if line.strip())
        models |= {r["model"] for r in records if r.get("model")}
    return models


def refuse_mixed_models(folder: Path, meta: dict, model: str | None) -> None:
    """One published score describes one model, so a run is finished on the model it started with."""
    others = models_asked(folder, meta) - {model}
    if others:
        raise SystemExit(
            f"{folder.name} was asked of {', '.join(sorted(others))}, and MODEL_ID is now {model}. "
            "Start a new run instead: ./scripts/eval.ps1 -New"
        )


def options_for(setting: str) -> dict:
    """One experiment's change, ready for the runner. Kept in the run folder, so a resumed run asks the same way."""
    declared = load_experiments()
    found = next((s for s in declared["settings"] if s["id"] == setting), None)
    if not found or "options" not in found:
        raise SystemExit(f"{setting} is not a setting to ask in harness/experiments.yaml.")
    options = dict(found["options"])
    if options.get("meanings") == "confirmed":
        options["meanings"] = declared["meanings"]
    return options


def cases_for(split: str, only: set[str] | None, answerable_only: bool = False) -> list[dict]:
    cases = []
    for q in load_gold()["questions"]:
        if q["split"] != split or (only and q["id"] not in only):
            continue
        if answerable_only and q["type"] not in ANSWERABLE:
            continue
        condition = "cleaned" if q["requires_cleaning"] else None
        base = {"id": q["id"], "question": q["question"], "tables": datasets_of(q)}
        cases.append({"key": q["id"], **base, "condition": condition})
        if q["requires_cleaning"] and not answerable_only:
            cases.append({"key": f"{q['id']}@raw", **base, "condition": "raw"})
    return cases


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--split", choices=["dev", "test"])
    parser.add_argument("--resume", help="a run folder to continue")
    parser.add_argument("--only", help="comma-separated question ids, for a quick check")
    parser.add_argument("--setting", help="an experiment in experiments.yaml: the answerable questions, one thing changed")
    parser.add_argument("--out", help="where to write results.json; defaults to the run folder")
    parser.add_argument("--gap-ms", type=int, default=6000, help="least time between model calls")
    args = parser.parse_args()
    check_engine()

    if args.resume:
        folder = Path(args.resume) if Path(args.resume).is_absolute() else (ROOT / args.resume).resolve()
        meta = json.loads((folder / "meta.json").read_text(encoding="utf-8"))
        use_model(folder)
        refuse_mixed_models(folder, meta, current_model())
    elif args.split:
        stamp = dt.datetime.now(dt.UTC).strftime("%Y%m%dT%H%MZ")
        only = set(args.only.split(",")) if args.only else None
        options = options_for(args.setting) if args.setting else None
        # "exp-", so eval.ps1 never takes an experiment for a test run to resume or publish.
        folder = RUNS / (f"exp-{args.setting}-{stamp}" if args.setting else f"{args.split}-{stamp}")
        folder.mkdir(parents=True)
        if options is not None:
            (folder / "settings.json").write_text(json.dumps(options, indent=2), encoding="utf-8")
            use_model(folder)
        cases = cases_for(args.split, only, answerable_only=options is not None)
        if not cases:
            raise SystemExit("No questions match.")
        meta = {
            "split": args.split,
            "setting": args.setting,
            "only": sorted(only) if only else None,
            "commit": git("rev-parse", "--short", "HEAD"),
            "dirty": bool(git("status", "--porcelain")),
            "started_at": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"),
            "engine": "1.4.3",
            "model": current_model(),
            # Where the finished run is published; a resumed run publishes to the same place.
            "out": args.out,
        }
        (folder / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
        (folder / "cases.json").write_text(json.dumps(cases, indent=2), encoding="utf-8")
    else:
        parser.error("give --split or --resume")

    target = args.out or meta.get("out")
    out = (ROOT / target).resolve() if target else folder / "results.json"
    if out == PUBLIC and (meta["split"] != "test" or meta["only"] or meta.get("setting")):
        raise SystemExit("Only a full test-split run is published to public/results.json.")

    npx = shutil.which("npx") or "npx"
    env = {
        **os.environ,
        "EVAL_CASES": str(folder / "cases.json"),
        "EVAL_ANSWERS": str(folder / "answers.jsonl"),
        "EVAL_MIN_GAP_MS": str(args.gap_ms),
        "EVAL_SETTINGS": str(folder / "settings.json") if (folder / "settings.json").exists() else "",
    }
    print(f"Asking {meta['split']} questions into {folder.relative_to(ROOT)}")
    asked = subprocess.run([npx, "vitest", "run", "--config", "harness/vitest.config.mts"], cwd=ROOT, env=env)
    if asked.returncode != 0:
        print("The runner failed. What it answered is kept; run again with --resume.", file=sys.stderr)

    results = score(folder)
    text = json.dumps(results, indent=2) + "\n"
    (folder / "results.json").write_text(text, encoding="utf-8")
    if not results["complete"]:
        # A partial run stays in its folder. Only a finished one reaches the page.
        print(f"Not complete: {len(results['missing'])} not run. Continue with --resume {folder.relative_to(ROOT)}")
        sys.exit(2)
    out.write_text(text, encoding="utf-8")
    print(f"Wrote {out.relative_to(ROOT)}")
    sys.exit(asked.returncode)


if __name__ == "__main__":
    main()
