#!/usr/bin/env python3
"""Classes 5–7 in the НВО trainer: the units of the MON program with their school months, a unit for every task,
and the 200 БЕЛ questions of „200 въпроса“ as trainer tasks (only code here – the content stays out of git).

  python3 -I tools/nvo-trener/klas.py --bank private/nvo-trener/bank-live.json --out private/nvo-trener/bank-klas.json \
      --units curriculum/units.json --bel-months <bel-months.json> --bel-tags <bel-tags.json> \
      --math-units <math-units.json> --math-tags <math-tags.json> \
      --podarak <admin export.json> --podarak-skills <podarak-skills.json> [--podarak-units <fixes.json>] [--skip pd-061,…]

Then: node scripts/admin.mjs trener-bank <out>  (the whole bank: tasks, modules, skills, units).

bank.units: [{id, g: 5–7, s: lit|lang|math, t, grp, mo: 1 = септември … 10 = юни, n, slug?}]; every task gets "u".
A task's unit is the LAST unit a pupil needs to have been taught to answer it, so the trainer can show a class only
what it has covered by today. BEL ids are short (b5-01 = 5th class, position 1 in curriculum/units.json), math ids
m5-01 … in teaching order. The 7th-class „Преговор за НВО“ units repeat works of the 5th/6th class: tasks always go
to the work's own class.
"""
import argparse
import json
import re
import sys

NEW_SKILLS = [
    {"id": "b-lit-mit-folklor", "sec": "lit", "w": 1, "t": "Митове, легенди, приказки, народни песни"},
    {"id": "b-lit-svetovna", "sec": "lit", "w": 1, "t": "Световна литература"},
]
PART = {1: (5, "lit"), 2: (5, "lang"), 3: (6, "lit"), 4: (6, "lang"), 5: (7, "lit"), 6: (7, "lang")}
PART_T = {"lit": "Литература", "lang": "Български език"}


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--bank", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--units", required=True)
    ap.add_argument("--bel-months")
    ap.add_argument("--bel-tags", required=True)
    ap.add_argument("--math-units")
    ap.add_argument("--math-tags")
    ap.add_argument("--podarak")
    ap.add_argument("--podarak-skills")
    ap.add_argument("--podarak-units", help="{id: later unit slug} – fixes for questions that need a later unit")
    ap.add_argument("--skip", default="", help="podarak ids left out of the trainer (e.g. waiting for a teacher)")
    a = ap.parse_args()

    bank = load(a.bank)
    cur = load(a.units)["units"]
    months = load(a.bel_months) if a.bel_months else {}
    problems = []

    # --- БЕЛ units -------------------------------------------------------------------------------------------
    by_slug, units = {}, []
    sec_n = {}
    for u in cur:
        sec_n.setdefault((u["grade"], u["section"]), []).append(u)
    for u in cur:
        same = sec_n[(u["grade"], u["section"])]
        i = same.index(u)
        mo = months.get(u["slug"], {}).get("mo")
        if not mo:  # no data: spread the section over the year in its order
            mo = 1 + (9 * i) // max(1, len(same) - 1) if len(same) > 1 else 1
            problems.append(f"месец по реда: {u['slug']} → {mo}")
        uid = f"b{u['grade']}-{u['position']:02d}"
        rec = {"id": uid, "g": u["grade"], "s": "lit" if u["section"] == "literature" else "lang", "t": u["title"],
               "grp": u["grp"], "mo": int(mo), "n": u["position"], "slug": u["slug"]}
        units.append(rec)
        by_slug[u["slug"]] = rec
    for slug, g, s, t, grp, n in [("x7-chetene", 7, "lang", "Четене с разбиране като на НВО", "Подготовка за НВО", 100),
                                  ("x7-zadacha25", 7, "lit", "Задача 25: тълкуване на цитат", "Подготовка за НВО", 101)]:
        mo = int(months.get(slug, {}).get("mo") or 1)
        rec = {"id": slug, "g": g, "s": s, "t": t, "grp": grp, "mo": mo, "n": n}
        units.append(rec)
        by_slug[slug] = rec
    # The 7th-class revision units („Преговор за НВО“) → the work's own unit in the 5th/6th class.
    own = {}
    for u in cur:
        if u["grade"] == 7 and u["grp"].startswith("Преговор"):
            base = u["title"].split(" – ")[0]
            orig = [x for x in cur if x["grade"] < 7 and x["title"].split(" – ")[0] == base]
            if orig:
                own[u["slug"]] = orig[0]["slug"]
            else:
                problems.append(f"няма оригинал за {u['slug']}")

    def bel_unit(slug):
        slug = own.get(slug, slug)
        if slug not in by_slug:
            raise SystemExit(f"Непозната тема: {slug}")
        return by_slug[slug]

    def later(x, y):
        return y if (y["g"], y["n"]) > (x["g"], x["n"]) else x

    # --- math units ------------------------------------------------------------------------------------------
    m_by = {}
    if a.math_units:
        mu = load(a.math_units)
        mu = mu["units"] if isinstance(mu, dict) and "units" in mu else mu
        for g in (5, 6, 7):
            for i, u in enumerate([x for x in mu if int(x["g"]) == g], 1):
                rec = {"id": f"m{g}-{i:02d}", "g": g, "s": "math", "t": u["t"], "grp": u.get("grp") or "", "mo": int(u["mo"]), "n": i}
                units.append(rec)
                m_by[u["id"]] = rec

    # --- tags on the trainer's tasks -------------------------------------------------------------------------
    bel_tags = load(a.bel_tags)
    math_tags = load(a.math_tags) if a.math_tags else {}
    mods = {m["id"]: m for m in bank["modules"]}
    missing = []
    for q in bank["questions"]:
        q.pop("u", None)
        if mods[q["m"]].get("area") == "math":
            t = math_tags.get(q["id"])
            if t and t in m_by:
                q["u"] = m_by[t]["id"]
            elif a.math_tags:
                missing.append(q["id"])
        elif q["m"].startswith("pd"):
            continue
        else:
            t = bel_tags.get(q["id"])
            if t:
                q["u"] = bel_unit(t)["id"]
            else:
                missing.append(q["id"])

    # --- „200 въпроса“ → six modules (one per class and part) ------------------------------------------------
    added = 0
    if a.podarak:
        skills = load(a.podarak_skills)
        fixes = load(a.podarak_units) if a.podarak_units else {}
        skip = {x.strip() for x in a.skip.split(",") if x.strip()}
        exp = load(a.podarak)
        items = [i["data"] for i in exp["items"] if i["module_slug"] == "podarak-200"]
        bank["modules"] = [m for m in bank["modules"] if not m["id"].startswith("pd")]
        bank["questions"] = [q for q in bank["questions"] if not q["m"].startswith("pd")]
        n0 = max([m.get("n", 0) for m in bank["modules"]] + [0])
        for part, (g, s) in PART.items():
            bank["modules"].append({"id": f"pd{g}-{s}", "n": n0 + part, "area": "klas", "title": f"{g}. клас · {PART_T[s]}",
                                    "desc": "Въпроси от „Голямото БЕЛ предизвикателство“ по програмата на класа"})
        for d in sorted(items, key=lambda x: x["n"]):
            qid = f"pd-{d['n']:03d}"
            if qid in skip:
                continue
            g, s = PART[d["part"]]
            u = bel_unit(d["unit"])
            if qid in fixes:
                u = later(u, bel_unit(fixes[qid]))
            sk = skills.get(qid)
            if not sk:
                raise SystemExit(f"Няма умение за {qid}")
            q = {"id": qid, "m": f"pd{g}-{s}", "t": "mc", "q": d["q"], "o": d["o"], "a": d["a"], "why": d["e"], "sk": sk, "u": u["id"]}
            if d.get("qt"):
                q["text"] = d["qt"].replace("\n", "<br>")
            bank["questions"].append(q)
            added += 1
        have = {x["id"] for x in bank["skills"]}
        bank["skills"] += [x for x in NEW_SKILLS if x["id"] not in have]

    # --- checks ----------------------------------------------------------------------------------------------
    ids = [q["id"] for q in bank["questions"]]
    if len(ids) != len(set(ids)):
        raise SystemExit("Повтарящи се id на задачи")
    known = {u["id"] for u in units}
    stray = [q["id"] for q in bank["questions"] if q.get("u") and q["u"] not in known]
    if stray:
        raise SystemExit(f"Задачи с непозната тема: {stray[:5]}")
    sk_ids = {x["id"] for x in bank["skills"]}
    nosk = [q["id"] for q in bank["questions"] if q.get("sk") and q["sk"] not in sk_ids]
    if nosk:
        raise SystemExit(f"Задачи с непознато умение: {nosk[:5]}")
    for u in units:
        if not re.fullmatch(r"[a-z0-9-]{2,16}", u["id"]):
            raise SystemExit(f"Лошо id на тема: {u['id']}")

    bank["units"] = units
    out = {k: bank.get(k) for k in ("passages", "questions", "modules", "dossiers", "math", "skills", "retell", "units")}
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)

    used = {}
    for q in bank["questions"]:
        u = q.get("u")
        g = next((x["g"] for x in units if x["id"] == u), None) if u else None
        used[g] = used.get(g, 0) + 1
    drafts = {m["id"] for m in bank["modules"] if m.get("draft")}
    print(json.dumps({"out": a.out, "questions": len(ids), "notDraft": sum(1 for q in bank["questions"] if q["m"] not in drafts),
                      "podarakAdded": added, "units": len(units), "byClass": {str(k): v for k, v in sorted(used.items(), key=lambda x: str(x[0]))},
                      "withoutUnit": len(missing), "withoutUnitIds": missing[:10]}, ensure_ascii=False, indent=1))
    for p in problems:
        print("·", p, file=sys.stderr)


if __name__ == "__main__":
    main()
