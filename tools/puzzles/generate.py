"""Puzzle candidate generator. Runs inside GNU Backgammon's embedded Python:

    SEED=1 GAMES=200 OUT=cands-1.jsonl gnubg -q -t -p tools/puzzles/generate.py

gnubg plays games against itself (0-ply, with some deliberate inaccuracies so the
positions vary), and every position along the way is screened as a puzzle:

- checker plays: the best move must beat the second best by a clear margin at
  2-ply, then again at 3-ply with the same best move;
- cube decisions (double / no double) and take / pass decisions: the right
  action must be clear by the same margin at 2-ply and 3-ply.

Each line of OUT is one verified candidate. build.py then picks, rates and
writes the library the app loads (web/public/puzzles/).
"""
import gnubg
import json
import os
import random
import sys

SEED = int(os.environ.get("SEED", "1"))
GAMES = int(os.environ.get("GAMES", "100"))
OUT = os.environ.get("OUT", "cands.jsonl")
MARGIN = float(os.environ.get("MARGIN", "0.04"))  # equity gap that makes an answer "clear"
CHECK_SAMPLE = float(os.environ.get("CHECK_SAMPLE", "0.6"))  # share of checker positions screened
rnd = random.Random(SEED)

for c in ("set display off", "set player 0 human", "set player 1 human",
          "set automatic roll off", "set automatic game off", "set jacoby off"):
    gnubg.command(c)


def ctx(plies):
    return {"cubeful": 1, "plies": plies, "deterministic": 1, "noise": 0.0, "prune": 1}


def set_plies(plies):
    for kind in ("chequerplay", "cubedecision"):
        gnubg.command("set evaluation %s evaluation plies %d" % (kind, plies))
        gnubg.command("set evaluation %s evaluation cubeful on" % kind)


def setup(board, dice, value=1, owner=-1, length=0, score=(0, 0)):
    """board = (opponent, me) with me on roll; score = (me, opponent)."""
    gnubg.command("new match %d" % length if length > 0 else "new session")
    if length > 0:
        gnubg.command("set score %d %d" % (score[1], score[0]))
        gnubg.command("set crawford off")
    gnubg.command("set turn 1")
    gnubg.command("set board %s" % gnubg.positionid(board))
    gnubg.command("set cube value %d" % value)
    gnubg.command("set cube owner %d" % owner if owner >= 0 else "set cube centre")
    gnubg.command("set dice %d %d" % tuple(dice))
    if gnubg.positionid(gnubg.board()) != gnubg.positionid(board):
        raise RuntimeError("position not set")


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
    """50 chars: opponent side then my side, each count as a letter (a = 0)."""
    return "".join(chr(97 + n) for side in board for n in side)


def hint(board, dice, plies, **cube):
    set_plies(plies)
    setup(board, dice, **cube)
    return (gnubg.hint(500) or {}).get("hint", [])


def r4(x):
    return round(float(x), 4)


def moves_out(board, h, n=10):
    out = []
    for m in h[:n]:
        pairs = gnubg.parsemove(m["move"])
        out.append({
            "m": m["move"],
            "eq": r4(m["equity"]),
            "d": r4(m["eqdiff"]),
            "p": [round(x, 3) for x in m.get("details", {}).get("probs", ())],
            "b": enc(apply_move(board, pairs)),
        })
    return out


def gap(h):
    return h[0]["equity"] - h[1]["equity"] if len(h) > 1 else 0.0


def checker_candidate(board, dice, ply, game, moveno):
    h0 = hint(board, dice, 0)
    if len(h0) < 3:
        return None, h0
    if rnd.random() > CHECK_SAMPLE:
        return None, h0
    h2 = hint(board, dice, 2)
    if gap(h2) < MARGIN:
        return None, h0
    h3 = hint(board, dice, 3)
    if gap(h3) < MARGIN or h3[0]["move"] != h2[0]["move"]:
        return None, h0
    rank0 = next((i for i, m in enumerate(h0) if m["move"] == h3[0]["move"]), 99)
    h1 = hint(board, dice, 1)
    rank1 = next((i for i, m in enumerate(h1) if m["move"] == h3[0]["move"]), 99)
    return {
        "kind": "move", "board": enc(board), "dice": list(dice),
        "cube": {"value": 1, "owner": "centre"}, "match": {"length": 0, "score": [0, 0]},
        "moves": moves_out(board, h3), "nlegal": len(h3),
        "rank0": rank0, "rank1": rank1, "gap2": r4(gap(h2)), "moveno": moveno, "game": "%d-%d" % (SEED, game),
    }, h0


def cube_eval(board, plies, value, owner, length, score):
    # cubeinfo(value, owner, move, length, score(player0, player1), crawford, bgv)
    ci = gnubg.cubeinfo(value, owner, 1, length, (score[1], score[0]), 0, 0)
    res = gnubg.cfevaluate(board, ci, ctx(plies))
    probs = gnubg.evaluate(board, ci, ctx(plies))
    return res, probs


def cube_candidates(board, game, moveno):
    """Pre-roll position: maybe a double/no-double puzzle and a take/pass puzzle."""
    out = []
    owner, value = -1, 1
    if rnd.random() < 0.25:
        owner, value = 1, 2  # I own a 2-cube: redouble decision
    length, score = 0, (0, 0)
    if rnd.random() < 0.3:
        length = rnd.choice((5, 7, 7, 9))
        score = (rnd.randint(0, length - 2), rnd.randint(0, length - 2))
        if value * 2 >= (length - score[0]) and value > 1:
            owner, value = -1, 1  # avoid dead cubes
    (opt, nd, dt, dp, rec, text), probs = cube_eval(board, 0, value, owner, length, score)
    if probs[0] < 0.55:
        return out
    (opt, nd, dt, dp, rec, text), probs = cube_eval(board, 2, value, owner, length, score)
    dbl = min(dt, dp)
    base = {"board": enc(board), "cube": {"value": value, "owner": "centre" if owner < 0 else "me"},
            "match": {"length": length, "score": list(score)}, "moveno": moveno, "game": "%d-%d" % (SEED, game)}
    want_cube = abs(dbl - nd) >= MARGIN and abs(dbl - nd) < 0.6
    want_take = not text.startswith("Too good") and abs(dt - dp) >= MARGIN and abs(dt - dp) < 0.6 and dt > nd - 0.15 and probs[0] < 0.93
    if not (want_cube or want_take):
        return out
    (opt3, nd3, dt3, dp3, rec3, text3), probs3 = cube_eval(board, 3, value, owner, length, score)
    dbl3 = min(dt3, dp3)
    ev = {"nd": r4(nd3), "dt": r4(dt3), "dp": r4(dp3), "text": text3, "p": [round(x, 3) for x in probs3[:5]],
          "ply2": text}
    if want_cube and abs(dbl3 - nd3) >= MARGIN and (dbl3 > nd3) == (dbl > nd):
        c = dict(base, kind="cube", answer="double" if dbl3 > nd3 else "nodouble", eval=ev)
        out.append(c)
    if want_take and abs(dt3 - dp3) >= MARGIN and (dt3 < dp3) == (dt < dp):
        c = dict(base, kind="take", answer="take" if dt3 < dp3 else "pass", eval=ev)
        out.append(c)
    return out


def initial():
    s = [0] * 25
    s[23], s[12], s[7], s[5] = 2, 5, 3, 5
    return (tuple(s), tuple(s))


def play_game(game, f):
    board = initial()
    moveno = 0
    while True:
        moveno += 1
        if moveno > 2 and sum(board[0]) and sum(board[1]):
            try:
                for c in cube_candidates(board, game, moveno):
                    f.write(json.dumps(c) + "\n")
            except Exception as e:
                sys.stderr.write("cube error %s\n" % e)
        if moveno == 1:
            a, b = rnd.randint(1, 6), rnd.randint(1, 6)
            while a == b:
                a, b = rnd.randint(1, 6), rnd.randint(1, 6)
            dice = (a, b)
        else:
            dice = (rnd.randint(1, 6), rnd.randint(1, 6))
        try:
            cand, h0 = checker_candidate(board, dice, 0, game, moveno)
        except Exception as e:
            sys.stderr.write("move error %s\n" % e)
            return
        if cand:
            f.write(json.dumps(cand) + "\n")
        if h0:
            # mostly gnubg's 0-ply choice; sometimes a weaker one so positions vary
            r = rnd.random()
            k = 0 if r < 0.8 else min(len(h0) - 1, rnd.randint(1, 4))
            board = apply_move(board, gnubg.parsemove(h0[k]["move"]))
        if sum(board[1]) == 0:
            return
        board = (board[1], board[0])  # opponent's turn: swap view
        f.flush()


with open(OUT, "a") as f:
    for g in range(GAMES):
        play_game(g, f)
        sys.stderr.write("seed %d game %d done\n" % (SEED, g))
