"""How often the names offered after an empty answer help, in two rounds.

    gold/names.yaml    round 1: names looked up in the tab and offered when they are spelled like the search
    gold/names-2.yaml  round 2: the same, and the model is asked for other names when none is

    uv run --project harness python harness/names.py check    # in CI: both declarations, and docs/BUILD.md against both records
    uv run --project harness python harness/names.py run      # asks the real model round 2, about fifteen minutes
    uv run --project harness python harness/names.py run --resume harness/runs/names-20261230T0800Z
    uv run --project harness python harness/names.py table --run harness/runs/names-20261230T0800Z

`run` asks and scores. `table` writes docs/names-2.json and prints the lines docs/BUILD.md must hold. Round 1 cannot be
run again, because the feature it measured has changed: docs/names.json is its record. The published accuracy uses
neither.
"""

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import yaml

from experiments import compare
from goldset import ENGINE, ROOT, check_engine, connect, matches
from run import RUNS, current_model, git
from score import read_answers

FIRST = ROOT / "harness" / "gold" / "names.yaml"
FIRST_RECORD = ROOT / "docs" / "names.json"
DECLARED = ROOT / "harness" / "gold" / "names-2.yaml"
RECORD = ROOT / "docs" / "names-2.json"
BUILD = ROOT / "docs" / "BUILD.md"
TABLE = "wfp_food_prices"
SCHEMA = 2


def load(path: Path = DECLARED) -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def fingerprint(path: Path = DECLARED) -> str:
    """Kept with the answers, so a question or rule changed after they were seen would show."""
    return hashlib.sha256(path.read_text(encoding="utf-8").encode()).hexdigest()


def questions(declared: dict) -> list[dict]:
    """Round 2's questions, then the searches of round 1 that found nothing, with the SQL the model wrote then."""
    found = []
    bands = [(b, d["column"], d["names"]) for b, d in declared["bands"].items()] + [("absent", "commodity", declared["absent"])]
    for band, column, names in bands:
        for at, (key, value) in enumerate(names.items(), 1):
            said = key if band == "absent" else value
            found.append({
                "id": f"{band}-{at:02}", "band": band, "column": column, "said": said, "sql": None,
                "name": None if band == "absent" else key, "question": declared["question"].format(said=said),
            })
    for q in json.loads(FIRST_RECORD.read_text(encoding="utf-8"))["questions"]:
        if q["found_nothing"]:
            found.append({
                "id": f"seen-{q['id']}", "band": f"seen-{q['band']}", "column": "admin1" if q["band"] == "region" else "commodity",
                "said": q["said"], "sql": q["sql"], "name": q["name"], "question": declared["question"].format(said=q["said"]),
            })
    return found


def first_problems(con) -> list[str]:
    """Round 1 held every name the data has except those left out by rule, and nothing absent was really there."""
    declared = load(FIRST)
    found = []
    held = {c: {v for (v,) in con.execute(f"SELECT DISTINCT {c} FROM {TABLE}").fetchall()} for c in ("commodity", "admin1")}
    for band, column in (("own-words", "commodity"), ("region", "admin1")):
        out = set(declared["built_with"].get(column, [])) | set(declared["ambiguous"].get(column, []))
        wrong = (set(declared[band]) | out) ^ held[column] | (set(declared[band]) & out)
        if wrong:
            found.append(f"{band} and the names left out are not exactly the data's: {sorted(wrong)}")
    extra = set(declared["filipino"]) - set(declared["own-words"])
    if extra:
        found.append(f"filipino names foods own-words does not: {sorted(extra)}")
    return found + absent_problems(declared["absent"], held["commodity"])


def absent_problems(english: list[str], held: set[str]) -> list[str]:
    return [f"{thing} is in the data" for thing in english if any(thing.removesuffix("s").lower() in name.lower() for name in held)]


def problems_in(declared: dict, con) -> list[str]:
    """Every right name is in the data, nothing absent is, and no name was used before."""
    found = []
    for band, part in declared["bands"].items():
        held = {v for (v,) in con.execute(f"SELECT DISTINCT {part['column']} FROM {TABLE}").fetchall()}
        found += [f"{band}: {name} is not in the data" for name in part["names"] if name not in held]
        written = [said for said in part["names"].values() if said.lower() in {h.lower() for h in held}]
        found += [f"{band}: the data already writes {said}" for said in written]
    foods = {v for (v,) in con.execute(f"SELECT DISTINCT commodity FROM {TABLE}").fetchall()}
    found += absent_problems(list(declared["absent"].values()), foods)
    first = load(FIRST)
    before = {s.lower() for band in ("own-words", "filipino", "region") for s in first[band].values()} | {s.lower() for s in first["absent"]}
    said = [q["said"].lower() for q in questions(declared) if not q["sql"]]
    found += [f"{s} was used before" for s in said if s in before | {d.lower() for d in declared["dev_names"]}]
    if len(said) != len(set(said)):
        found.append("two questions use the same words")
    return found


# ── asking ───────────────────────────────────────────────────────────────────────────────────────


def ask(folder: Path, asked: list[dict], choices: int, gap_ms: int) -> int:
    cases = [{
        "key": q["id"], "id": q["id"], "question": q["question"], "tables": [TABLE], "condition": None,
        "means": {} if q["name"] is None else {q["column"]: q["name"]}, "choices": choices, **({"obeys": q["sql"]} if q["sql"] else {}),
    } for q in asked]
    (folder / "cases.json").write_text(json.dumps(cases, indent=2, ensure_ascii=False), encoding="utf-8")
    env = {
        **os.environ,
        "EVAL_CASES": str(folder / "cases.json"),
        "EVAL_ANSWERS": str(folder / "answers.jsonl"),
        "EVAL_MIN_GAP_MS": str(gap_ms),
        "EVAL_SETTINGS": "",
    }
    npx = shutil.which("npx") or "npx"
    return subprocess.run([npx, "vitest", "run", "--config", "harness/vitest.config.mts"], cwd=ROOT, env=env).returncode


def run(declared: dict, resume: str | None, gap_ms: int) -> None:
    if resume:
        folder = (ROOT / resume).resolve()
        meta = json.loads((folder / "meta.json").read_text(encoding="utf-8"))
        if (meta["model"], meta["declaration"]) != (current_model(), fingerprint()):
            raise SystemExit(f"{folder.name} was asked of another model, or the questions changed since. Start a new run.")
    else:
        folder = RUNS / f"names-{dt.datetime.now(dt.UTC):%Y%m%dT%H%MZ}"
        folder.mkdir(parents=True)
        meta = {
            "declaration": fingerprint(), "model": current_model(), "commit": git("rev-parse", "--short", "HEAD"),
            "dirty": bool(git("status", "--porcelain")), "started_at": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"),
        }
        (folder / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    if ask(folder, questions(declared), declared["choices"], gap_ms) != 0:
        print("The runner failed. What it answered is kept.", file=sys.stderr)
    show(tally(folder, declared))


# ── scoring ──────────────────────────────────────────────────────────────────────────────────────


def judge(q: dict, answer: dict, con) -> dict:
    """One question: what came back first, what was offered, and what choosing the meant name gave."""
    want = [[float(con.execute(f"SELECT count(*) FROM {TABLE} WHERE {q['column']} = ?", [q["name"]]).fetchone()[0])]] if q["name"] else None
    looks, after, asked = answer["names"]["looks"], answer["names"]["after"], answer["names"]["asked"]
    right = lambda got: bool(want and got and got["total"] == len(got["rows"]) and matches(["records"], want, got["rows"], False)[0])
    first = answer["status"] == "answered" and right(answer["result"])
    holds = lambda offers: any(q["name"] in offer["names"] for offer in offers if offer["column"] == q["column"])
    any_name = lambda offers: any(offer["names"] for offer in offers)
    return {
        "id": q["id"],
        "band": q["band"],
        "said": q["said"],
        "name": q["name"],
        "status": answer["status"],
        "right_first": first,
        "found_nothing": answer["status"] == "answered" and looks[0]["foundNothing"],
        # What spelling alone offered, then what was offered once the model had been asked for other names.
        "spelled": looks[0]["spelled"],
        "offered": looks[0]["offers"],
        "right_name_spelled": holds(looks[0]["spelled"]),
        "right_name_offered": holds(looks[0]["offers"]),
        "only_wrong_spelled": any_name(looks[0]["spelled"]) and not holds(looks[0]["spelled"]),
        "only_wrong_offered": any_name(looks[0]["offers"]) and not holds(looks[0]["offers"]),
        "asked": bool(asked),
        "other_names": [given["names"] for given in asked["given"]] if asked else [],
        # Where the meant name stood in each list it was chosen from.
        "chosen": [look["chosen"]["place"] for look in looks if look["chosen"]] if after else [],
        "right_after": first or (after is not None and after["status"] == "answered" and right(after["result"])),
        "sent_after": after["sent"] if after else 0,
        "sql": answer["sql"],
        "sql_after": after["sql"] if after else None,
    }


def leaked(question: str, answer: dict) -> list[str]:
    """What a request for other names held beyond the question, the columns and words of the model's own SQL."""
    asked = answer["names"]["asked"]
    if not asked:
        return []
    body = json.loads(asked["body"])
    words = lambda text: {w for w in re.split(r"[^\w]+", text.lower()) if w}
    found = [w for item in body["looked_for"] for w in words(" ".join(item["text"])) - words(answer["sql"])]
    found += [] if body["question"] == question else [body["question"]]
    found += [k for table in body["tables"] for column in table["schema"] for k in column if k not in {"column", "type"}]
    found += [k for k in body if k not in {"purpose", "question", "tables", "join", "semantics", "rows_included", "looked_for"}]
    return found + [str(v) for v in (body["join"], body["semantics"], body["rows_included"]) if v]


def tally(folder: Path, declared: dict) -> dict:
    meta = json.loads((folder / "meta.json").read_text(encoding="utf-8"))
    if meta["declaration"] != fingerprint():
        raise SystemExit("The questions or rules changed after this run was asked.")
    answers = read_answers(folder)
    asked = questions(declared)
    missing = [q["id"] for q in asked if q["id"] not in answers or "notRun" in answers[q["id"]]]
    if missing:
        raise SystemExit(f"Not complete: {len(missing)} not asked. Continue with run --resume {folder.relative_to(ROOT).as_posix()}")
    con = connect()
    rows = [judge(q, answers[q["id"]], con) for q in asked]
    if any(r["sent_after"] for r in rows):
        raise SystemExit("FAIL a request was sent after a name was chosen")
    if leaks := {q["id"]: more for q in asked if (more := leaked(q["question"], answers[q["id"]]))}:
        raise SystemExit(f"FAIL a request for other names held more than it may: {leaks}")
    labels = {b: d["label"] for b, d in declared["bands"].items()}
    bands = []
    for band in dict.fromkeys(q["band"] for q in asked):
        part = [r for r in rows if r["band"] == band]
        count = lambda key: sum(bool(r[key]) for r in part)
        line = {"band": band, "label": labels.get(band, band), "n": len(part), "found_nothing": count("found_nothing"), "asked": count("asked"), "only_wrong_spelled": count("only_wrong_spelled"), "only_wrong_offered": count("only_wrong_offered")}
        if not band.endswith("absent"):
            change = compare({r["id"]: r["right_first"] for r in part}, {r["id"]: r["right_after"] for r in part})
            line |= {
                "right_first": count("right_first"), "right_name_spelled": count("right_name_spelled"), "right_name_offered": count("right_name_offered"),
                "offered_first": sum(r["chosen"][:1] == [1] for r in part), "right_after": change["passed"],
                "effect": change["effect"], "ci": change["ci"], "p": change["p"],
                # The feature says nothing here: a wrong name that still finds rows.
                "wrong_not_empty": sum(r["status"] == "answered" and not r["found_nothing"] and not r["right_first"] for r in part),
                "refused": sum(r["status"] in {"clarify", "unanswerable"} for r in part),
            }
        bands.append(line)
    # The SQL of a seen question is scripted, so only the others say which model and instructions were asked.
    used = [answers[q["id"]] for q in asked if not q["sql"]]
    return {
        "schema": SCHEMA,
        "run_id": folder.name,
        "run_at": max(a["at"] for a in used),
        "declaration": meta["declaration"],
        "commit": meta["commit"],
        "dirty": meta["dirty"],
        "engine": ENGINE,
        "model": ", ".join(sorted({a["model"] for a in used if a["model"]})),
        "prompt_version": ", ".join(sorted({a["promptVersion"] for a in used if a["promptVersion"]})),
        "names_prompt_version": ", ".join(sorted({a["names"]["asked"]["promptVersion"] for a in answers.values() if (a.get("names") or {}).get("asked")})),
        "bands": bands,
        "questions": rows,
    }


def first_markdown(record: dict) -> list[str]:
    """Round 1's result lines, as docs/BUILD.md holds them."""
    lines = []
    for b in record["bands"]:
        if b["band"] != "absent":
            lines.append(f"| {b['label']} | {b['n']} | {b['right_first']} | {b['found_nothing']} | {b['right_name_offered']} | {b['any_name_offered'] - b['right_name_offered']} | {b['right_after']} |")
    absent = next(b for b in record["bands"] if b["band"] == "absent")
    lines.append(f"Of {absent['n']} foods the data does not have, {absent['found_nothing']} found nothing, and {absent['any_name_offered']} of those were offered another food's name.")
    return lines


def markdown(record: dict) -> list[str]:
    """The result lines docs/BUILD.md must hold, word for word, so its figures cannot drift from the record."""
    lines = [
        "| How the name was said | Asked | Right first | Right name by spelling | Right name with other names | Only wrong names offered | Right after choosing |",
        "|---|---|---|---|---|---|---|",
    ]
    by = {b["band"]: b for b in record["bands"]}
    for b in record["bands"]:
        if not b["band"].startswith("seen") and b["band"] != "absent":
            lines.append(f"| {b['label']} | {b['n']} | {b['right_first']} | {b['right_name_spelled']} | {b['right_name_offered']} | {b['only_wrong_offered']} | {b['right_after']} |")
    lines.append(f"Foods the data does not have: {by['absent']['n']} asked, and another food's name was offered for {by['absent']['only_wrong_offered']}.")
    for band, words in (("seen-own-words", "near misses of the data's own words"), ("seen-filipino", "Filipino market names"), ("seen-region", "regions by name")):
        b = by[band]
        lines.append(f"Round 1's {words} that found nothing: {b['n']} asked again, {b['right_after']} right after choosing, only wrong names offered for {b['only_wrong_offered']}.")
    b = by["seen-absent"]
    lines.append(f"Round 1's absent foods: {b['n']} asked again, another food's name offered for {b['only_wrong_offered']}.")
    lines.append(f"The model was asked for other names {sum(b['asked'] for b in record['bands'])} times.")
    return lines


def show(record: dict) -> None:
    print("\n".join(markdown(record)))
    for b in record["bands"]:
        print(json.dumps(b, ensure_ascii=False))
    for r in record["questions"]:
        offered = "; ".join(f"{o['column']} {o['searched']} -> {o['kind']} {o['names']}" for o in r["offered"])
        state = "right" if r["right_first"] else "right after choosing" if r["right_after"] else "nothing" if r["found_nothing"] else f"{r['status']} (not right)"
        print(f"  {r['id']} {r['said']} [{r['name']}]: {state}. {offered} | other names: {r['other_names']}")


def check(declared: dict) -> None:
    con = connect()
    found = first_problems(con) + problems_in(declared, con)
    text = BUILD.read_text(encoding="utf-8")
    for record_path, declared_path, schema, lines in ((FIRST_RECORD, FIRST, 1, first_markdown), (RECORD, DECLARED, SCHEMA, markdown)):
        if not record_path.exists():
            continue
        record = json.loads(record_path.read_text(encoding="utf-8"))
        if record["schema"] != schema or record["declaration"] != fingerprint(declared_path):
            found.append(f"{record_path.name} is not of the declared questions, or one changed after it was run")
        found += [f"docs/BUILD.md lacks this line of {record_path.name}: {line}" for line in lines(record) if line not in text]
    if found:
        raise SystemExit("\n".join(f"FAIL {p}" for p in found))
    asked = questions(declared)
    print(f"OK {len([q for q in asked if not q['sql']])} new questions declared, {len([q for q in asked if q['sql']])} asked again; " + ("docs/BUILD.md matches both records" if RECORD.exists() else "round 2 is not run yet"))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["check", "run", "table"])
    parser.add_argument("--resume", help="a names run folder to continue")
    parser.add_argument("--run", help="the finished run to write to docs/names-2.json")
    parser.add_argument("--gap-ms", type=int, default=4500, help="least time between model calls")
    args = parser.parse_args()
    check_engine()
    declared = load()
    if args.command == "check":
        check(declared)
    elif args.command == "run":
        found = problems_in(declared, connect())
        if found:
            raise SystemExit("\n".join(f"FAIL {p}" for p in found))
        run(declared, args.resume, args.gap_ms)
    else:
        if not args.run:
            parser.error("give the run folder with --run")
        record = tally((ROOT / args.run).resolve(), declared)
        RECORD.write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
        print(f"Wrote {RECORD.relative_to(ROOT).as_posix()}")
        print("\n".join(markdown(record)))


if __name__ == "__main__":
    main()
