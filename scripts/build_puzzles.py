#!/usr/bin/env python3
"""Turn data/questions.csv (exported from the question bank sheet) into one
JSON file per day in puzzles/, plus puzzles/index.json listing them all.

Run from the repo root:  python3 scripts/build_puzzles.py
"""
import csv
import json
import re
import sys
from collections import OrderedDict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "questions.csv"
OUT = ROOT / "puzzles"


def num(s):
    s = (s or "").strip()
    if s == "":
        return None
    v = float(s)
    return int(v) if v.is_integer() else v


def decimals(values):
    return max((len(str(v).split(".")[1]) if isinstance(v, float) else 0) for v in values)


def build():
    days = OrderedDict()
    with SRC.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            days.setdefault(row["date"], []).append(row)

    OUT.mkdir(exist_ok=True)
    index = []
    for n, (date, rows) in enumerate(sorted(days.items()), start=1):
        chart = rows[0]["chart"].strip().lower()
        base = {"number": n, "date": date, "title": rows[0]["question"]}
        if (rows[0].get("footnote") or "").strip():
            base["footnote"] = rows[0]["footnote"].strip()   # shown under the button; the subtitle ends in *
        if (rows[0].get("about") or "").strip():
            base["about"] = rows[0]["about"].strip()   # "About the data": what exactly is measured
        if chart in ("bars", "circles", "heat"):
            # bars: one Given (the biggest on Mondays, a smaller one on Tuesdays) or none (Wednesdays: five to size)
            given = [r for r in rows if r["role"] == "Given"]
            answers = [r for r in rows if r["role"] == "Answer"]
            if len(rows) != 5 or len(given) > 1 or (chart != "bars" and len(given) != 1):
                sys.exit(f"{date}: {chart} need 1 given and 4 answers" + (" (or 5 answers on no-given days)" if chart == "bars" else ""))
            first = rows[0]
            values = [num(r["answer"]) for r in rows]
            item = lambda r: {"name": r["item"], "value": num(r["answer"]), "source": r["source"], "note": r["notes"]}
            puzzle = {**base, "type": chart, "subtitle": first["subtitle"], "unit": first["unit"],
                      "decimals": decimals(values),
                      "anchor": item(given[0]) if given else None,
                      "items": [item(r) for r in answers]}
        elif chart == "parts":
            if len(rows) != 4:
                sys.exit(f"{date}: the new pie needs 4 slices")
            puzzle = {**base, "type": "parts", "subtitle": rows[0]["subtitle"], "unit": "%",
                      "items": [{"name": r["item"], "value": num(r["answer"]), "source": r["source"], "note": r["notes"]} for r in rows]}
        elif chart == "pie":
            if len(rows) != 4:
                sys.exit(f"{date}: pies need 4 questions")
            puzzle = {**base, "type": "pies", "subtitle": "Four pies, one slice each. Drag the edge of each slice.",
                      "items": [{"name": r["item"], "subtitle": r["subtitle"], "value": num(r["answer"]),
                                 "source": r["source"], "note": r["notes"]} for r in rows]}
        elif chart == "slope":
            if len(rows) != 4:
                sys.exit(f"{date}: slopes need 4 items")
            sub = rows[0]["subtitle"]
            years = re.findall(r"(\d{4})", sub)
            if len(years) < 2:
                sys.exit(f"{date}: slope subtitle must name the two years")
            values = [num(r["answer"]) for r in rows] + [num(r["then"]) for r in rows]
            puzzle = {**base, "type": "slopes", "subtitle": sub, "unit": rows[0]["unit"],
                      "from": years[0], "to": years[1], "decimals": decimals(values),
                      "items": [{"name": r["item"], "then": num(r["then"]), "value": num(r["answer"]),
                                 "source": r["source"], "note": r["notes"]} for r in rows]}
        else:
            sys.exit(f"{date}: unknown chart type {chart!r}")
        (OUT / f"{date}.json").write_text(json.dumps(puzzle, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        index.append({"number": n, "date": date, "type": puzzle["type"], "title": puzzle["title"]})

    (OUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(index)} puzzles to {OUT.relative_to(ROOT)}/")


if __name__ == "__main__":
    build()
