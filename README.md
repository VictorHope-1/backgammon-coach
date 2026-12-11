# Backgammon Coach

A web app for playing backgammon against GNU Backgammon (gnubg) and getting
chess.com-style coaching on your games.

**Status:** steps 1 and 2 of the plan. You can play matches (1, 3, 5 or 7 points) against gnubg,
with the doubling cube and the Crawford rule, then review each game: gnubg judges every checker
play, double, take and pass, and labels it best, good, inaccuracy, mistake or blunder.

### Post-game review

When a game ends, press **Review this game** (or pick a game after the match). The app sends every
decision in the game log to the engine (2-ply, cubeful) and labels it by the equity it lost against
gnubg's best choice:

| Equity lost | Label |
| --- | --- |
| under 0.0005 | Best |
| under 0.04 | Good |
| 0.04 to 0.08 | Inaccuracy |
| 0.08 to 0.16 | Mistake |
| 0.16 or more | Blunder |

Cube decisions are judged the same way, using normalised cubeful equities (a pass is worth 1.0).
Moves with only one legal play are marked *Forced*. The review lives in `web/src/game/review.ts`
and the screen in `web/src/components/Review.tsx`.

## How it fits together

```
web/      React + TypeScript app (Vite). Rules, match flow and the board live here.
engine/   Small HTTP service that runs inside gnubg's built-in Python.
```

The browser never runs gnubg itself. The engine service runs gnubg **unmodified as
a separate program** and the app sends it positions over HTTP. That keeps the app's
own code separate from gnubg's GPL licence. Check this with a lawyer before a public launch.

### Engine API (`engine/server.py`)

All positions are from the point of view of the player on roll:

- `board`: `[opponent[25], me[25]]`. Index 0–23 are that player's own points 1–24, and index 24 is their bar. This is the same layout as `gnubg.board()`.
- `cube`: `{ "value": 2, "owner": "centre" | "me" | "opponent" }`
- `match`: `{ "length": 5, "score": [me, opponent], "crawford": false }` (length 0 = money game)

| Endpoint | Body | Returns |
| --- | --- | --- |
| `GET /health` | | `{ ok: true }` |
| `POST /moves` | board, cube, match, `dice: [3, 1]`, `plies` (0–3, default 2) | every legal move, best first, with equity, `eqdiff` (loss against the best move) and the resulting board |
| `POST /cube` | board, cube, match, `plies` | `noDouble`, `doubleTake`, `doubleDrop` equities for the doubler, gnubg's recommendation text and win/gammon probabilities |

## Running it locally

1. Start the engine, either with Docker:
   ```
   docker compose up --build engine
   ```
   or with gnubg installed directly (`apt install gnubg` on Ubuntu/Debian):
   ```
   gnubg -q -t -p engine/server.py
   ```
   The engine listens on port 8765.
2. Start the web app:
   ```
   cd web
   npm install
   npm run dev
   ```
   Open http://localhost:5173. Vite forwards `/engine/*` to the engine.

## Tests

```
cd web && npm test
```

With the engine running, `ENGINE_TEST=1 npm test` also runs the tests that call gnubg.

The move generator has also been checked against gnubg on 1,585 positions from
random games. Both produced exactly the same set of legal moves every time.
