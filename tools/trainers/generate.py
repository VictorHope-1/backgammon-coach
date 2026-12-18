"""Data for the opening and race trainers. Runs inside GNU Backgammon's Python:

    WHAT=openings OUT=openings.json gnubg -q -t -p tools/trainers/generate.py
    WHAT=race OUT=race.json COUNT=400 gnubg -q -t -p tools/trainers/generate.py

openings: gnubg's best plays (3-ply) for the 15 opening rolls, then (2-ply) every
reply roll to each of those openings.
race: random no-contact races near the doubling window, with the double/no double
and take/pass answers at 3-ply (money game, centred cube).

Entries use the puzzle library's raw format (web/src/puzzles/library.ts), so the app
decodes them the same way. Copy OUT to web/public/trainers/.
"""
import gnubg
import json
import os
import random
import sys

WHAT = os.environ.get("WHAT", "openings")
OUT = os.environ.get("OUT", WHAT + ".json")
COUNT = int(os.environ.get("COUNT", "400"))
rnd = random.Random(int(os.environ.get("SEED", "7")))

for c in ("set display off", "set player 0 human", "set player 1 human",
          "set automatic roll off", "set automatic game off", "set jacoby off"):
    gnubg.command(c)


def set_plies(plies):
    for kind in ("chequerplay", "cubedecision"):
        gnubg.command("set evaluation %s evaluation plies %d" % (kind, plies))
        gnubg.command("set evaluation %s evaluation cubeful on" % kind)


def setup(board, dice):
    gnubg.command("new session")
    gnubg.command("set turn 1")
    gnubg.command("set board %s" % gnubg.positionid(board))
    gnubg.command("set cube centre")
    gnubg.command("set cube value 1")
    gnubg.command("set dice %d %d" % tuple(dice))


def apply_move(board, pairs):
    opp, me = [list(s) for s in board]
    for frm, to in pairs:
        me[frm - 1 if frm <= 24 else 24] -= 1
        if to > 0:
            me[to - 1] += 1
            o = 24 - to
            if opp[o] == 1:
                opp[o] = 0
                opp[24] += 1
    return (tuple(opp), tuple(me))


def enc(board):
    return "".join(chr(97 + n) for side in board for n in side)


def hint(board, dice, plies):
    set_plies(plies)
    setup(board, dice)
    return (gnubg.hint(500) or {}).get("hint", [])


def r4(x):
    return round(float(x), 4)


def raw_move(pid, board, dice, h, n=6):
    return {
        "id": pid, "k": "m", "r": 0, "th": [], "b": enc(board), "d": list(dice), "n": len(h),
        "mv": [[m["move"], r4(m["equity"]), [round(x, 3) for x in m.get("details", {}).get("probs", ())],
                enc(apply_move(board, gnubg.parsemove(m["move"])))] for m in h[:n]],
    }


def initial():
    s = [0] * 25
    s[23], s[12], s[7], s[5] = 2, 5, 3, 5
    return (tuple(s), tuple(s))


def openings():
    out = []
    start = initial()
    for a in range(6, 0, -1):
        for b in range(a - 1, 0, -1):
            h = hint(start, (a, b), 3)
            first = raw_move("o%d%d" % (a, b), start, (a, b), h)
            out.append(first)
            after = apply_move(start, gnubg.parsemove(h[0]["move"]))
            board = (after[1], after[0])  # the other player is on roll
            for c in range(6, 0, -1):
                for d in range(c, 0, -1):
                    hr = hint(board, (c, d), 2)
                    if not hr:
                        continue
                    r = raw_move("o%d%d-%d%d" % (a, b, c, d), board, (c, d), hr)
                    r["after"] = h[0]["move"]
                    out.append(r)
            sys.stderr.write("opening %d%d done\n" % (a, b))
    return out


def random_side(pips_lo, pips_hi):
    """15 checkers, no contact (all within points 1-11 of their own side), pips in range."""
    for _ in range(1000):
        s = [0] * 25
        off = rnd.randint(0, 4)
        for _ in range(15 - off):
            p = min(int(rnd.triangular(0, 11, 4)), 10)
            s[p] += 1
        pips = sum((i + 1) * n for i, n in enumerate(s))
        if pips_lo <= pips <= pips_hi:
            return tuple(s), pips
    return None, 0


def race():
    out = []
    seen = set()
    tries = 0
    while len(out) < COUNT and tries < COUNT * 40:
        tries += 1
        me, mp = random_side(35, 110)
        if not me:
            continue
        # the opponent: about as far, sometimes a bit ahead or behind
        target = mp * rnd.uniform(0.95, 1.18)
        opp, op = random_side(int(target) - 3, int(target) + 3)
        if not opp:
            continue
        board = (opp, me)
        key = enc(board)
        if key in seen:
            continue
        seen.add(key)
        ci = gnubg.cubeinfo(1, -1, 1, 0, (0, 0), 0, 0)
        ctx = {"cubeful": 1, "plies": 3, "deterministic": 1, "noise": 0.0, "prune": 1}
        opt, nd, dt, dp, rec, text = gnubg.cfevaluate(board, ci, ctx)
        probs = gnubg.evaluate(board, ci, ctx)
        dbl = min(dt, dp)
        # only positions where the answer is in doubt for a human: near the window
        if probs[0] < 0.62 or probs[0] > 0.92:
            continue
        base = {"r": 0, "th": ["race"], "b": key, "cv": 1, "ev": [r4(nd), r4(dt), r4(dp)], "vt": text,
                "p": [round(x, 3) for x in probs[:5]], "pips": [mp, op]}
        if abs(dbl - nd) >= 0.02:
            out.append(dict(base, id="r%dc" % len(out), k="c", a="double" if dbl > nd else "nodouble"))
        if dt > nd - 0.2 and abs(dt - dp) >= 0.02 and not text.startswith("Too good"):
            out.append(dict(base, id="r%dt" % len(out), k="t", a="take" if dt < dp else "pass"))
        if len(out) % 20 == 0:
            sys.stderr.write("race %d\n" % len(out))
    return out


data = openings() if WHAT == "openings" else race()
with open(OUT, "w") as f:
    json.dump({"version": 1, "items": data}, f, separators=(",", ":"))
sys.stderr.write("%d items -> %s\n" % (len(data), OUT))
