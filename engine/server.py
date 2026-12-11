"""gnubg engine service.

Run inside GNU Backgammon's embedded Python:
    gnubg -q -t -p engine/server.py

gnubg runs unmodified as a separate process; the app talks to it over HTTP.

Conventions (all from the point of view of the player ON ROLL, called "me"):
  board: [opponent[25], me[25]]; index 0..23 = that player's own points 1..24,
         index 24 = that player's bar. Same layout as gnubg.board().
  cube:  {"value": 1, "owner": "centre" | "me" | "opponent"}
  match: {"length": 0 for money or N, "score": [me, opponent], "crawford": bool}
"""
import gnubg
import json
import os
import sys
import traceback
from http.server import BaseHTTPRequestHandler, HTTPServer

PORT = int(os.environ.get("ENGINE_PORT", "8765"))
OWNER = {"centre": -1, "center": -1, "me": 1, "opponent": 0}


def quiet(c):
    gnubg.command(c)


for c in ("set display off", "set player 0 human", "set player 1 human",
          "set automatic roll off", "set automatic game off", "set jacoby off"):
    quiet(c)


def parse(req):
    board = tuple(tuple(int(x) for x in side) for side in req["board"])
    if len(board) != 2 or any(len(s) != 25 for s in board):
        raise ValueError("board must be two lists of 25 ints")
    cube = req.get("cube") or {}
    match = req.get("match") or {}
    length = int(match.get("length", 0))
    me, opp = (match.get("score") or [0, 0])
    crawford = bool(match.get("crawford", False))
    value = int(cube.get("value", 1))
    owner = OWNER[cube.get("owner", "centre")]
    plies = max(0, min(int(req.get("plies", 2)), 3))
    return board, value, owner, length, int(me), int(opp), crawford, plies


def evalctx(plies):
    return {"cubeful": 1, "plies": plies, "deterministic": 1, "noise": 0.0, "prune": 1}


def setup_state(board, value, owner, length, me, opp, crawford, dice, plies):
    """Drive gnubg's game state so hint() works for this exact position."""
    quiet("new match %d" % length if length > 0 else "new session")
    if length > 0:
        quiet("set score %d %d" % (opp, me))  # player 0 = opponent, player 1 = me
        quiet("set crawford %s" % ("on" if crawford else "off"))
    quiet("set turn 1")
    quiet("set board %s" % gnubg.positionid(board))
    quiet("set cube value %d" % value)
    quiet("set cube owner %d" % owner if owner >= 0 else "set cube centre")
    quiet("set dice %d %d" % tuple(dice))
    for kind in ("chequerplay", "cubedecision"):
        quiet("set evaluation %s evaluation plies %d" % (kind, plies))
        quiet("set evaluation %s evaluation cubeful on" % kind)
    # gnubg rotates the board for the player on roll; confirm it took.
    got = gnubg.board()
    if gnubg.positionid(got) != gnubg.positionid(board):
        raise RuntimeError("engine failed to set position")


def apply_move(board, pairs):
    opp, me = [list(s) for s in board]
    for frm, to in pairs:
        me[frm - 1 if frm <= 24 else 24] -= 1
        if to > 0:
            me[to - 1] += 1
            o = 24 - to  # opponent's index for my point `to`
            if opp[o] == 1:
                opp[o] = 0
                opp[24] += 1
    return [opp, me]


def handle_moves(req):
    board, value, owner, length, me, opp, crawford, plies = parse(req)
    dice = [int(d) for d in req["dice"]]
    setup_state(board, value, owner, length, me, opp, crawford, dice, plies)
    h = gnubg.hint(500) or {}
    out = []
    for m in h.get("hint", []):
        pairs = gnubg.parsemove(m["move"])
        out.append({
            "move": m["move"],
            "pairs": [list(p) for p in pairs],
            "equity": m["equity"],
            "eqdiff": m["eqdiff"],
            "probs": m.get("details", {}).get("probs"),
            "board": apply_move(board, pairs),
        })
    return {"moves": out}


def handle_cube(req):
    board, value, owner, length, me, opp, crawford, plies = parse(req)
    ci = gnubg.cubeinfo(value, owner, 1, length, (opp, me), 1 if crawford else 0, 0)
    optimal, nodouble, take, drop, rec, text = gnubg.cfevaluate(board, ci, evalctx(plies))
    probs = gnubg.evaluate(board, ci, evalctx(plies))
    return {
        "optimal": optimal, "noDouble": nodouble, "doubleTake": take,
        "doubleDrop": drop, "recommendation": rec, "text": text,
        "probs": list(probs[:5]), "cubelessEquity": probs[5],
    }


ROUTES = {"/moves": handle_moves, "/cube": handle_cube}


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            return self._send(200, {"ok": True})
        self._send(404, {"error": "not found"})

    def do_POST(self):
        fn = ROUTES.get(self.path)
        if not fn:
            return self._send(404, {"error": "not found"})
        try:
            n = int(self.headers.get("Content-Length", "0"))
            req = json.loads(self.rfile.read(n) or b"{}")
            self._send(200, fn(req))
        except Exception as e:
            traceback.print_exc(file=sys.stderr)
            self._send(400, {"error": str(e)})

    def log_message(self, *a):
        pass


sys.stderr.write("gnubg engine listening on :%d\n" % PORT)
HTTPServer(("127.0.0.1" if os.environ.get("ENGINE_LOCAL") else "0.0.0.0", PORT), Handler).serve_forever()
