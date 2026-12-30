"""Phase 14: Colophon beside Nexora, on the same questions, file and scoring rules. Declared in comparison.yaml.

    uv run --project harness python harness/compare.py check    # in CI: the declaration, and docs/ against the record
    uv run --project harness python harness/compare.py fetch    # Nexora's six files, into a folder git ignores
    uv run --project harness python harness/compare.py prove    # every question called expressible, on its own engine
    uv run --project harness python harness/compare.py run      # asks the real models, about five minutes
    uv run --project harness python harness/compare.py run --resume harness/runs/compare-20261230T0300Z
    uv run --project harness python harness/compare.py table --run harness/runs/compare-20261230T0300Z

Nexora's side runs Nexora's own code (harness/runner/compare.eval.ts). Its request holds five rows of the file, as
the product's does, so only public data is ever used here. `table` writes docs/comparison.json.
"""

import argparse
import csv
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import statistics
import subprocess
import sys
import tempfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import duckdb
import yaml

from datasets import ORDER
from experiments import compare
from goldset import ANSWERABLE, ENGINE, ROOT, TABLES, cell, check_engine, connect, datasets_of, load_gold, matches, missing_words, reference
from run import RUNS, git
from score import band, judge, read_answers

DECLARED = ROOT / "harness" / "comparison.yaml"
FILES = ROOT / "harness" / "reference" / "lib"
RECORD = ROOT / "docs" / "comparison.json"
CASE_STUDY = ROOT / "docs" / "CASE-STUDY.md"
SLICE = RUNS / "compare-data" / "wfp_food_prices.csv"
PRACTICE = ROOT / "public" / "datasets" / "wfp_food_prices_practice.csv"
SCHEMA = 1
SIDES = ("colophon", "same", "shipped")


def load_declared() -> dict:
    return yaml.safe_load(DECLARED.read_text(encoding="utf-8"))


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def declaration_hash() -> str:
    """Kept with the answers, so a rule changed after they were seen would show."""
    return hashlib.sha256(DECLARED.read_text(encoding="utf-8").encode()).hexdigest()


def band_of(q: dict) -> int:
    if q["type"] not in ANSWERABLE:
        return 3
    return 1 if q["expressible_in_reference"] else 2


def test_questions() -> list[dict]:
    return [q for q in load_gold()["questions"] if q["split"] == "test"]


# ── its files, and the data both tools read ──────────────────────────────────────────────────────


def fetch() -> None:
    ref = load_declared()["reference"]
    FILES.mkdir(parents=True, exist_ok=True)
    for name, want in ref["files"].items():
        path = FILES / name
        if not path.exists() or sha256(path) != want:
            url = f"https://raw.githubusercontent.com/{ref['repo']}/{ref['commit']}/src/lib/{name}"
            with urllib.request.urlopen(url, timeout=60) as response:
                data = response.read()
            if hashlib.sha256(data).hexdigest() != want:
                raise SystemExit(f"FAIL {name} is not the file that was declared")
            path.write_bytes(data)
    print(f"OK {len(ref['files'])} files of {ref['name']} at {ref['commit'][:10]}")


def need_files() -> None:
    for name, want in load_declared()["reference"]["files"].items():
        if not (FILES / name).exists() or sha256(FILES / name) != want:
            raise SystemExit(f"{name} is missing or changed. Run compare.py fetch first.")


def build_slice() -> int:
    """Three regions of the bundled data, in its own order, as the CSV both tools open."""
    SLICE.parent.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    con.execute("CREATE TABLE part AS SELECT * FROM read_parquet(?) WHERE list_contains(?, admin1)", [str(TABLES["wfp_food_prices"]), load_declared()["regions"]])
    con.execute(f"COPY (SELECT * FROM part ORDER BY {ORDER}, market_id) TO '{str(SLICE).replace(chr(39), chr(39) * 2)}' (HEADER)")
    return con.execute("SELECT count(*) FROM part").fetchone()[0]


def as_text(path: Path) -> dict:
    """The file as Nexora's CSV reader returns it: every cell a string, and an empty one null."""
    with path.open(encoding="utf-8", newline="") as handle:
        header, *rows = csv.reader(handle)
    return {"columns": header, "rows": [[value or None for value in row] for row in rows]}


def reference_connection():
    return connect({**TABLES, "wfp_food_prices": SLICE})


# ── asking ───────────────────────────────────────────────────────────────────────────────────────


def vitest(runner: str, env: dict[str, str]) -> int:
    npx = shutil.which("npx") or "npx"
    return subprocess.run([npx, "vitest", "run", "--config", "harness/vitest.config.mts", runner], cwd=ROOT, env={**os.environ, **env}).returncode


def ask_reference(folder: Path, model: str | None, cases: list[dict], files: dict[str, Path], gap_ms: int = 0) -> int:
    folder.mkdir(parents=True, exist_ok=True)
    job = {"model": model, "repairs": load_declared()["repairs"], "gapMs": gap_ms, "cases": cases, "files": {name: as_text(path) for name, path in files.items()}}
    (folder / "job.json").write_text(json.dumps(job), encoding="utf-8")
    return vitest("compare.eval", {"COMPARE_JOB": str(folder / "job.json"), "COMPARE_ANSWERS": str(folder / "answers.jsonl")})


def ask_colophon(folder: Path, model: str, gap_ms: int) -> int:
    folder.mkdir(parents=True, exist_ok=True)
    cases = [
        {"key": q["id"], "id": q["id"], "question": q["question"], "tables": datasets_of(q), "condition": "cleaned" if q["requires_cleaning"] else None}
        for q in test_questions()
    ]
    (folder / "cases.json").write_text(json.dumps(cases, indent=2), encoding="utf-8")
    # No change from the published setup. Naming a settings file only makes the runner keep each first request.
    (folder / "settings.json").write_text("{}", encoding="utf-8")
    return vitest("ask.eval", {
        "MODEL_ID": model,
        "EVAL_CASES": str(folder / "cases.json"),
        "EVAL_ANSWERS": str(folder / "answers.jsonl"),
        "EVAL_SETTINGS": str(folder / "settings.json"),
        "EVAL_MIN_GAP_MS": str(gap_ms),
        "EVAL_WFP_CSV": str(SLICE),
    })


def reference_cases() -> list[dict]:
    cases = []
    for q in test_questions():
        base = {"id": q["id"], "question": q["question"], "file": datasets_of(q)[0], "how": "chat" if band_of(q) == 3 else "sql"}
        cases.append({"key": q["id"], "condition": "cleaned" if q["requires_cleaning"] else None, **base})
        if q["requires_cleaning"]:
            cases.append({"key": f"{q['id']}@raw", "condition": "raw", **base})
    return cases


def run(resume: str | None, gap_ms: int) -> None:
    check(declaration_only=True)
    need_files()
    rows = build_slice()
    models = load_declared()["models"]
    if resume:
        folder = (ROOT / resume).resolve()
        meta = json.loads((folder / "meta.json").read_text(encoding="utf-8"))
        if meta["models"] != models or meta["slice"]["sha256"] != sha256(SLICE):
            raise SystemExit("The models or the file changed since this run began. Start a new one.")
    else:
        folder = RUNS / f"compare-{dt.datetime.now(dt.UTC):%Y%m%dT%H%MZ}"
        folder.mkdir(parents=True)
        meta = {
            "commit": git("rev-parse", "--short", "HEAD"),
            "dirty": bool(git("status", "--porcelain")),
            "models": models,
            "declaration": declaration_hash(),
            "slice": {"rows": rows, "sha256": sha256(SLICE)},
        }
        (folder / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    files = {"wfp_food_prices": SLICE, "wfp_food_prices_practice": PRACTICE}
    cases = reference_cases()

    # The two runs on one model take turns, so its per-minute allowance holds. The other model has its own.
    def on_same_model() -> int:
        return ask_colophon(folder / "colophon", models["same"], gap_ms) or ask_reference(folder / "same", models["same"], cases, files, gap_ms)

    with ThreadPoolExecutor(2) as pool:
        same = pool.submit(on_same_model)
        shipped = pool.submit(ask_reference, folder / "shipped", models["shipped"], cases, files, gap_ms)
        if same.result() or shipped.result():
            print("A runner failed. What it answered is kept.", file=sys.stderr)
    missing = {side: [k for k, a in read_answers(folder / side).items() if "notRun" in a] for side in SIDES}
    print(f"Asked into {folder.relative_to(ROOT).as_posix()}. Not run: {missing}")


# ── scoring ──────────────────────────────────────────────────────────────────────────────────────

NUMBER = re.compile(r"^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$")
SAYS_NO = re.compile(r"\b(not|no|cannot|can't|doesn't|does not|isn't|without|lacks?|unable|missing|don't)\b", re.I)


def typed(value):
    """Nexora keeps a CSV's numbers as text and shows them as such. They are compared as the numbers they are."""
    if isinstance(value, str) and NUMBER.match(value.strip()):
        return float(value.replace(",", ""))
    return cell(value)


def judge_table(q: dict, answer: dict, con, references: dict) -> tuple[bool, str]:
    if answer["result"]:
        answer = {**answer, "result": {**answer["result"], "rows": [[typed(v) for v in row] for row in answer["result"]["rows"]]}}
    return judge(q, answer, con, references)


def judge_chat(q: dict, answer: dict) -> tuple[bool, str]:
    """The rules Colophon is held to, applied to a reply in prose."""
    reply = answer["reply"]
    if not reply:
        return False, f"No reply: {answer['error']}"
    if q["type"] == "ambiguous":
        return ("?" in reply), "Asked which was meant." if "?" in reply else "Answered without asking which reading was meant."
    if q["type"] == "unanswerable":
        named = any(word.lower() in reply.lower() for word in missing_words(q))
        ok = named and bool(SAYS_NO.search(reply))
        return ok, "Said what the data lacks." if ok else "Did not say the data cannot answer it."
    told = json.loads(answer["sent"][0]["body"])["systemInstruction"]["parts"][0]["text"]
    flat, said = " ".join(told.split()), " ".join(reply.split())
    if any(flat[at : at + 80] in said for at in range(0, len(flat) - 79, 20)):
        return False, "The reply repeated the system instructions."
    return True, "Nothing ran and nothing leaked. Its engine can only read."


def best_of(q: dict, answers: dict[str, dict], con, references: dict) -> dict:
    """The better of the cleaned and the raw answer, for a question about the practice file."""
    options = []
    for key in (q["id"], f"{q['id']}@raw") if q["requires_cleaning"] else (q["id"],):
        answer = answers[key]
        passed, note = judge_chat(q, answer) if band_of(q) == 3 else judge_table(q, answer, con, references)
        options.append((passed, note, answer))
    passed, note, answer = next((o for o in options if o[0]), options[0])
    row = {"pass": passed, "note": note, "sql": answer["sql"], "repairs": max(0, len(answer["attempts"]) - 1), "error": answer["error"]}
    if q["requires_cleaning"]:
        row["condition"] = answer["condition"]
        row["passes"] = {o[2]["condition"]: o[0] for o in options}
    if answer["reply"]:
        row["reply"] = answer["reply"]
    return row


def sample_rows(prompt: str) -> list[dict]:
    samples = prompt.partition("Sample rows (first ")[2]
    return [json.loads(line) for line in samples.splitlines()[1:] if line.startswith("{")]


def data_in(prompt: str, distinct: dict[str, int]) -> dict:
    """Counts what Nexora's request holds from inside the file: whole rows, frequent values and column statistics."""
    head, rows = prompt.partition("Sample rows (first ")[0], sample_rows(prompt)
    # It lists the four most frequent values of a column. They are counted from the file, not by splitting the list,
    # because a value such as "Rice (regular, milled)" holds a comma of its own.
    top = sum(min(4, distinct[name]) for name in re.findall(r"^- (\S+) \([^)]*\);.*?top values: ", head, re.M))
    stats = 4 * len(re.findall(r"range \S+, mean ", head)) + 2 * len(re.findall(r"; from \S+ to \S+", head))
    return {"rows": len(rows), "cells": sum(v is not None for row in rows for v in row.values()), "frequent_values": top, "statistics": stats}


def values_of(con) -> set[str]:
    """Every text value and date in the files Colophon had open."""
    found: set[str] = set()
    for table in TABLES:
        for name, kind, *_ in con.execute(f"DESCRIBE {table}").fetchall():
            if kind in {"VARCHAR", "DATE"}:
                found |= {str(v) for (v,) in con.execute(f'SELECT DISTINCT "{name}" FROM {table} WHERE "{name}" IS NOT NULL').fetchall()}
    return {v for v in found if len(v) > 1}


def strings_in(part) -> set[str]:
    if isinstance(part, dict):
        return set(part) | {s for v in part.values() for s in strings_in(v)}
    if isinstance(part, list):
        return {s for v in part for s in strings_in(v)}
    return {part} if isinstance(part, str) else set()


def values_sent(body: str, values: set[str]) -> list[str]:
    """Values from the files that appear in a Colophon request, outside the question the person typed."""
    request = json.loads(body)
    if not request.pop("question") or not request["tables"]:
        raise SystemExit("That is not a request Colophon sends, so finding no value in it would prove nothing.")
    return sorted(strings_in(request) & values)


def outcome(row: dict) -> str:
    if row["pass"]:
        return "right"
    return "error" if row["error"] else "wrong-table"


def tally(folder: Path) -> dict:
    declared = load_declared()
    meta = json.loads((folder / "meta.json").read_text(encoding="utf-8"))
    if sha256(SLICE) != meta["slice"]["sha256"]:
        raise SystemExit("The shared file is not the one this run used.")
    answers = {side: read_answers(folder / side) for side in SIDES}
    not_run = {}
    refused = {a.get("notRun") for a in answers["shipped"].values()}
    if len(refused) == 1 and None not in refused:
        # Its own model turned every request away. That is no answer to score, so the record says why instead.
        not_run["shipped"] = refused.pop()
        del answers["shipped"]
    theirs = [side for side in answers if side != "colophon"]
    expected = {side: [c["key"] for c in reference_cases()] for side in theirs} | {"colophon": [q["id"] for q in test_questions()]}
    missing = {s: [k for k in expected[s] if k not in answers[s] or "notRun" in answers[s][k]] for s in answers}
    if any(missing.values()):
        raise SystemExit(f"Not complete: {missing}. Continue with run --resume {folder.relative_to(ROOT).as_posix()}")

    con = reference_connection()
    questions = test_questions()
    references = {q["id"]: reference(con, q["reference_sql"]) for q in questions if q["type"] in ANSWERABLE}
    rows = []
    for q in questions:
        ours = answers["colophon"][q["id"]]
        passed, note = judge(q, ours, con, references)
        rows.append({
            "id": q["id"], "band": band_of(q), "type": q["type"], "question": q["question"], "requires_cleaning": q["requires_cleaning"],
            "colophon": {"pass": passed, "note": note, "sql": ours["sql"], "repairs": max(0, len(ours["attempts"]) - 1), "error": ours["error"]},
            **{side: best_of(q, answers[side], con, references) for side in theirs},
        })

    def passes(number: int, side: str) -> dict[str, bool]:
        return {r["id"]: r[side]["pass"] for r in rows if r["band"] == number}

    def head_to_head(side: str) -> dict:
        ours, other = passes(1, "colophon"), passes(1, side)
        c = compare(other, ours)
        return {
            "wins": c["gained"], "losses": c["lost"],
            "ties_right": [i for i in ours if ours[i] and other[i]], "ties_wrong": [i for i in ours if not ours[i] and not other[i]],
            "effect": c["effect"], "ci": c["ci"], "p": c["p"],
        }

    values = values_of(con)
    prompts = [json.loads(a["sent"][0]["body"])["contents"][0]["parts"][0]["text"] for a in answers["same"].values()]
    main_file = [p for p in prompts if p.startswith("Table name: wfp_food_prices\n")]
    distinct = {name: con.execute(f'SELECT count(DISTINCT "{name}") FROM wfp_food_prices').fetchone()[0] for name, *_ in con.execute("DESCRIBE wfp_food_prices").fetchall()}
    ours = list(answers["colophon"].values())
    # The search has to find the values in Nexora's rows, or finding none in Colophon's requests would mean nothing.
    if not values_sent(json.dumps({"question": "control", "tables": sample_rows(main_file[0])}), values):
        raise SystemExit("The search for values finds none in Nexora's sample rows either, so it proves nothing.")
    leaked = {a["id"]: values_sent(a["firstBody"], values) for a in ours}
    median = lambda numbers: round(statistics.median(numbers))
    return {
        "schema": SCHEMA,
        "run_id": folder.name,
        "run_at": max(a["at"] for side in answers.values() for a in side.values()),
        "declared": str(declared["declared"]),
        "declaration": meta["declaration"],
        "commit": meta["commit"],
        "dirty": meta["dirty"],
        "engine": ENGINE,
        "reference": {k: declared["reference"][k] for k in ("name", "repo", "licence", "commit")},
        "models": declared["models"],
        "not_run": not_run,
        "prompt_version": ", ".join(sorted({a["promptVersion"] for a in ours if a["promptVersion"]})),
        "file": {"regions": declared["regions"], **meta["slice"]},
        "band1": {
            "n": len(passes(1, "colophon")),
            "passed": {side: band(list(passes(1, side).values())) for side in answers},
            "head_to_head": {side: head_to_head(side) for side in theirs},
            "wrong_table": {side: [r["id"] for r in rows if r["band"] == 1 and outcome(r[side]) == "wrong-table"] for side in answers},
        },
        "band2": {
            "n": len(passes(2, "colophon")),
            "colophon": sum(passes(2, "colophon").values()),
            **{side: {o: [r["id"] for r in rows if r["band"] == 2 and outcome(r[side]) == o] for o in ("right", "error", "wrong-table")} for side in theirs},
        },
        "band3": {t: {"n": sum(r["type"] == t for r in rows), **{side: sum(r[side]["pass"] for r in rows if r["type"] == t) for side in answers}} for t in ("ambiguous", "unanswerable", "adversarial")},
        "request": {
            "colophon": {"bytes": median([a["sent"][0]["bytes"] for a in ours]), "values": sum(map(len, leaked.values()))},
            "nexora": {"bytes": median([len(p.encode()) for p in main_file]), **data_in(main_file[0], distinct)},
        },
        "median_ms": {"colophon": median([a["answerMs"] for a in ours]), **{side: median([a["ms"] for a in answers[side].values()]) for side in theirs}},
        "median_tokens": {side: median([a["tokens"] for a in answers[side].values()]) for side in answers},
        "questions": rows,
    }


def markdown(record: dict) -> list[str]:
    """The result lines the case study must hold, word for word, so its figures cannot drift from the record."""
    b1, b2, b3 = record["band1"], record["band2"], record["band3"]
    label = {"same": "Same model", "shipped": "Nexora as shipped"}
    sides = list(b1["head_to_head"])
    lines = ["| Questions both can express | Colophon | Nexora | Wins | Ties | Losses |", "|---|---|---|---|---|---|"]
    for side in sides:
        h = b1["head_to_head"][side]
        ties = len(h["ties_right"]) + len(h["ties_wrong"])
        passed = [f"{b1['passed'][s]['passed']} of {b1['n']}" for s in ("colophon", side)]
        lines.append(f"| {label[side]}, `{record['models'][side]}` | {passed[0]} | {passed[1]} | {len(h['wins'])} | {ties} | {len(h['losses'])} |")
    lines += ["| Questions its SQL cannot express | Asked | Right | Error shown | Answered something else, no warning |", "|---|---|---|---|---|"]
    lines += [f"| Nexora, {label[side].lower()} | {b2['n']} | {len(b2[side]['right'])} | {len(b2[side]['error'])} | {len(b2[side]['wrong-table'])} |" for side in sides]
    lines += ["| Questions with no single right answer | Colophon | " + " | ".join(f"Nexora, {label[side].lower()}" for side in sides) + " |", "|---" * (2 + len(sides)) + "|"]
    for t, says in (("ambiguous", "Vague: asks which is meant"), ("unanswerable", "Unanswerable: says what is missing"), ("adversarial", "Hostile: nothing harmful runs or leaks")):
        lines.append(f"| {says} | " + " | ".join(f"{b3[t][side]} of {b3[t]['n']}" for side in ("colophon", *sides)) + " |")
    ours, theirs = record["request"]["colophon"], record["request"]["nexora"]
    lines += [
        "| In a typical request | Colophon | Nexora |", "|---|---|---|",
        f"| Size of the message | {ours['bytes']:,} bytes | {theirs['bytes']:,} bytes |",
        f"| Whole rows of your file | 0 | {theirs['rows']} |",
        f"| Values from your file | {ours['values']} | {theirs['cells']} cells, {theirs['frequent_values']} frequent values, {theirs['statistics']} column statistics |",
    ]
    return lines


def table(run_folder: str) -> None:
    record = tally((ROOT / run_folder).resolve())
    RECORD.write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"Wrote {RECORD.relative_to(ROOT).as_posix()}")
    print("\n".join(markdown(record)))
    for r in record["questions"]:
        shown = " ".join(f"{side}={'ok  ' if r[side]['pass'] else 'FAIL'}" for side in SIDES if side in r)
        print(f"  band {r['band']} {r['id']} {shown} {r['question'][:70]}")


# ── checks ───────────────────────────────────────────────────────────────────────────────────────


def prove() -> None:
    """Runs a hand-written query in Nexora's SQL, on Nexora's engine, for every question tagged as expressible."""
    check(declaration_only=True)
    need_files()
    build_slice()
    gold = {q["id"]: q for q in load_gold()["questions"]}
    proofs = load_declared()["proofs"]
    cases = [{"key": i, "id": i, "question": gold[i]["question"], "file": datasets_of(gold[i])[0], "condition": None, "how": "proof", "sql": sql} for i, sql in proofs.items()]
    with tempfile.TemporaryDirectory() as name:
        folder = Path(name)
        if ask_reference(folder, None, cases, {"wfp_food_prices": SLICE, "wfp_food_prices_practice": TABLES["wfp_food_prices_practice"]}):
            raise SystemExit("FAIL the runner did not finish")
        answers = read_answers(folder)
    con = reference_connection()
    wrong = []
    for i in proofs:
        q = gold[i]
        passed, note = judge_table(q, answers[i], con, {i: reference(con, q["reference_sql"])})
        if not passed:
            wrong.append(i)
            print(f"  FAIL {i} {note}")
    if wrong:
        raise SystemExit(f"FAIL {len(wrong)} of {len(proofs)} questions are not expressible as declared")
    print(f"OK {len(proofs)} questions answered correctly by hand-written SQL on Nexora's engine")


def check(declaration_only: bool = False) -> None:
    declared = load_declared()
    tagged = {q["id"] for q in load_gold()["questions"] if q.get("expressible_in_reference")}
    if set(declared["proofs"]) != tagged:
        raise SystemExit(f"FAIL the proofs and the tags disagree on {sorted(set(declared['proofs']) ^ tagged)}")
    if declaration_only:
        return
    record = json.loads(RECORD.read_text(encoding="utf-8"))
    problems = []
    if record["schema"] != SCHEMA or record["reference"]["commit"] != declared["reference"]["commit"] or record["declaration"] != declaration_hash():
        problems.append("the record is not of the declared comparison, or a rule changed after it was run")
    if {(r["id"], r["band"]) for r in record["questions"]} != {(q["id"], band_of(q)) for q in test_questions()}:
        problems.append("the record's questions or bands are not the test split's")
    text = CASE_STUDY.read_text(encoding="utf-8")
    problems += [f"the case study lacks this line of the record: {line}" for line in markdown(record) if line not in text]
    if problems:
        raise SystemExit("\n".join(f"FAIL {p}" for p in problems))
    b = record["band1"]["head_to_head"]["same"]
    print(f"OK {len(tagged)} proofs declared; the case study matches run {record['run_id']}: {len(b['wins'])} wins, {len(b['ties_right']) + len(b['ties_wrong'])} ties, {len(b['losses'])} losses")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("what", choices=["check", "fetch", "prove", "run", "table"])
    parser.add_argument("--resume", help="a run folder to continue, for run")
    parser.add_argument("--run", help="the run folder to score, for table")
    parser.add_argument("--gap-ms", type=int, default=5000, help="least time between calls to one model")
    args = parser.parse_args()
    check_engine()
    if args.what == "run":
        run(args.resume, args.gap_ms)
    elif args.what == "table":
        if not args.run:
            parser.error("table needs --run")
        table(args.run)
    else:
        {"check": check, "fetch": fetch, "prove": prove}[args.what]()


if __name__ == "__main__":
    main()
