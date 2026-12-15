"""Build the puzzle library from generate.py's verified candidates.

    python3 tools/puzzles/build.py cands-*.jsonl > web/public/puzzles/library.json

Removes duplicates and trivial positions, tags each puzzle with themes, rates its
difficulty (chess.com-style, about 600 to 2400) and writes compact JSON.
"""
import hashlib
import json
import sys
from statistics import NormalDist

MAX_GAP = 0.6      # checker plays where every alternative loses this much are too obvious
CUBE_MAX = 0.45    # same for cube margins
CUBE_CAP = 900     # most puzzles kept per cube answer type (they outnumber checker plays)


def dec(b):
    v = [ord(c) - 97 for c in b]
    return v[:25], v[25:]  # opponent, me (me on roll)


def furthest(side):
    if side[24]:
        return 25
    for i in range(23, -1, -1):
        if side[i]:
            return i + 1
    return 0


def contact(opp, me):
    return furthest(me) + furthest(opp) > 25


def made(side):
    return {i + 1 for i in range(24) if side[i] >= 2}


def prime(side):
    best = run = 0
    for i in range(24):
        run = run + 1 if side[i] >= 2 else 0
        best = max(best, run)
    return best


def checker_themes(c):
    opp, me = dec(c["board"])
    best = c["moves"][0]
    opp2, me2 = dec(best["b"])
    th = []
    hits = opp2[24] - opp[24]
    if c["moveno"] <= 4:
        th.append("opening")
    if not contact(opp, me):
        th.append("bearoff" if furthest(me) <= 6 else "race")
    else:
        if furthest(me) <= 6:
            th.append("contactbearoff")
        if me[24]:
            th.append("entering")
        if hits >= 2 or (hits and len([p for p in made(me2) if p <= 6]) >= 3):
            th.append("blitz")
        elif hits:
            th.append("hitting")
        if prime(me2) >= 4 and prime(me2) > prime(me):
            th.append("priming")
        new = made(me2) - made(me)
        if new and "priming" not in th:
            th.append("anchor" if max(new) >= 19 else "pointmaking")
        if len([p for p in made(me) if p >= 19]) >= 2:
            th.append("backgame")
        back_before = sum(me[18:24])
        back_after = sum(me2[18:24])
        if back_after < back_before and not hits and "anchor" not in th:
            th.append("escaping")
        if not th or th == ["opening"]:
            th.append("positional")
    return th


def cube_themes(c):
    opp, me = dec(c["board"])
    ev = c["eval"]
    th = []
    if c["kind"] == "cube":
        if c["answer"] == "double":
            th.append("double")
        elif ev["text"].lower().startswith("too good"):
            th.append("toogood")
        else:
            th.append("nodouble")
    else:
        th.append(c["answer"])
    if c["cube"]["owner"] == "me":
        th.append("redouble")
    if c["match"]["length"]:
        th.append("matchplay")
    th.append("racecube" if not contact(opp, me) else "contactcube")
    return th


def margin(c):
    ev = c["eval"]
    if c["kind"] == "cube":
        return abs(min(ev["dt"], ev["dp"]) - ev["nd"])
    return abs(ev["dt"] - ev["dp"])


def checker_raw(c):
    mv = c["moves"]
    gap = mv[0]["eq"] - mv[1]["eq"]
    close = sum(1 for m in mv[1:] if mv[0]["eq"] - m["eq"] < 0.12)
    raw = (0.3 - min(gap, 0.3)) * 6
    raw += 1.3 if c["rank0"] > 0 else 0
    raw += 0.6 if c["rank1"] > 0 else 0
    raw += 0.18 * min(close, 5)
    raw -= 0.6 if c["nlegal"] <= 4 else 0
    return raw


def cube_raw(c):
    m = margin(c)
    raw = (0.35 - min(m, 0.35)) * 5
    ev = c["eval"]
    t2, t3 = ev["ply2"].lower(), ev["text"].lower()
    raw += 0.8 if t2 != t3 else 0
    raw += 0.4 if c["match"]["length"] else 0
    raw += 0.3 if c["kind"] == "take" else 0
    p = ev["p"]
    raw += 0.4 if p[1] > 0.2 else 0  # gammons make it trickier
    return raw


def rate(items, rawfn):
    items.sort(key=rawfn)
    nd = NormalDist(1400, 380)
    n = len(items)
    for i, c in enumerate(items):
        q = (i + 0.5) / n
        c["rating"] = int(round(min(2400, max(600, nd.inv_cdf(q))) / 10) * 10)


def pid(c):
    key = c["board"] + json.dumps([c.get("dice"), c["cube"], c["match"], c["kind"]])
    return hashlib.sha1(key.encode()).hexdigest()[:8]


def main(paths):
    seen = set()
    moves, cubes = [], []
    for p in paths:
        for line in open(p):
            try:
                c = json.loads(line)
            except ValueError:
                continue
            k = pid(c)
            if k in seen:
                continue
            seen.add(k)
            c["id"] = k
            if c["kind"] == "move":
                mv = c["moves"]
                if len(mv) < 2 or mv[0]["eq"] - mv[1]["eq"] > MAX_GAP:
                    continue
                c["themes"] = checker_themes(c)
                moves.append(c)
            else:
                if margin(c) > CUBE_MAX:
                    continue
                c["themes"] = cube_themes(c)
                cubes.append(c)
    # Cube candidates come up far more often than checker plays: keep a sample of each
    # answer type (ids are hashes, so sorting by id is a fair shuffle).
    by_type = {}
    for c in sorted(cubes, key=lambda c: c["id"]):
        by_type.setdefault(c["themes"][0], []).append(c)
    cubes = [c for group in by_type.values() for c in group[:CUBE_CAP]]
    rate(moves, checker_raw)
    rate(cubes, cube_raw)
    out = []
    for c in moves:
        out.append({
            "id": c["id"], "k": "m", "r": c["rating"], "th": c["themes"], "b": c["board"], "d": c["dice"],
            "mv": [[m["m"], round(m["eq"], 3), m["p"]] for m in c["moves"][:8]],
            "n": c["nlegal"],
        })
    for c in cubes:
        ev = c["eval"]
        out.append({
            "id": c["id"], "k": "c" if c["kind"] == "cube" else "t", "r": c["rating"], "th": c["themes"], "b": c["board"],
            "cv": c["cube"]["value"], "co": c["cube"]["owner"][0],
            **({"ml": c["match"]["length"], "sc": c["match"]["score"]} if c["match"]["length"] else {}),
            "a": c["answer"], "ev": [round(ev["nd"], 3), round(ev["dt"], 3), round(ev["dp"], 3)], "vt": ev["text"], "p": ev["p"],
        })
    out.sort(key=lambda x: x["id"])
    stats = {}
    for x in out:
        stats[x["th"][0]] = stats.get(x["th"][0], 0) + 1
    sys.stderr.write("%d puzzles: %d checker, %d cube/take\n%s\n" % (len(out), len(moves), len(cubes), json.dumps(stats, sort_keys=True)))
    json.dump({"version": 1, "engine": "GNU Backgammon 1.07, 3-ply cubeful", "puzzles": out}, sys.stdout, separators=(",", ":"))


main(sys.argv[1:])
