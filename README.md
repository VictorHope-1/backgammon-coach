# Gammonly

A web app for playing backgammon against GNU Backgammon (gnubg) and getting
chess.com-style coaching on your games.

**Status:** version 1: play, review, puzzles, accounts, installable on phones. You can play matches (1, 3, 5 or 7 points) against gnubg,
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
Moves with only one legal play are marked *Forced*.

### Coaching extras

- **Accuracy**: each player gets a performance rating (PR, gnubg-style: average equity lost per
  unforced decision x 500, lower is better) and a 0-100 accuracy score, `100 x e^(-PR/40)`.
  PR 5 (world class) is about 88 accuracy, PR 10 about 78, PR 20 about 61.
- **Explanations**: each mistake gets plain-English notes on why gnubg's choice is better: hits,
  points made, primes, shots left (out of 36 rolls), bearing off, and winning and gammon chances.
  Cube decisions are explained from the winning chances and gnubg's verdict. These notes are
  heuristics (`web/src/game/explain.ts`); the equity numbers are the real verdict.
- **History**: every finished or abandoned game is saved in the browser (`web/src/history.ts`), with
  its review once it has been run. The start screen lists past matches with their accuracy, and
  saved reviews reopen without the engine. The review lives in `web/src/game/review.ts`
and the screen in `web/src/components/Review.tsx`.

### Learn (beginners)

The **Learn** tab is a short course: the board and goal, moving, doubles, hitting and the bar,
bearing off, gammons, the doubling cube and good opening moves, with moves to try on the board
(checked against a goal) and quick quizzes, ending in a 1-point practice game against gnubg with a
"what would gnubg play?" hint button. A new account is offered the course on first open (Learn or
Skip); players who already have games or puzzle attempts aren't asked. Lessons live in
`web/src/learn/lessons.ts`; `lessons.test.ts` checks every exercise can be solved.

### Puzzles

The **Puzzles** tab has thousands of positions where one answer is clearly best: checker plays,
double / no double, and take / pass (money play and match scores). They come from gnubg playing
itself; a position becomes a puzzle only when gnubg's best choice beats the next one by at least
0.04 equity at both 2-ply and 3-ply (`tools/puzzles/`).

- **Rated solving**, chess.com-style: your first try at each puzzle moves your puzzle rating (Elo,
  starting at 1200), and puzzles are picked near your rating. Train everything, only checker plays,
  only cube decisions, or one of 21 themes (openings, blitz, priming, bear-off, too good to double...).
- **Answers and explanations**: after each puzzle you see gnubg's top moves with the equity each one
  loses and its winning chances, plain-English notes on why the best move is better, and the key idea
  of the theme. The **library** lists every puzzle with filters, and shows any answer on request.
- **Daily puzzle**, streaks and recent attempts. Progress is saved in the browser and, on the hosted
  app, on the server too, so it follows you between phone and laptop.

Rebuilding the library (needs gnubg; about an hour on 3 cores). The current library came from 1,200 self-play games: 40,531 verified candidates, reduced to 17,375 puzzles (12,875 checker plays and 4,500 cube decisions, at most 900 of each cube answer type):

```
for s in 1 2 3; do SEED=$s GAMES=400 OUT=cands-$s.jsonl gnubg -q -t -p tools/puzzles/generate.py & done; wait
python3 tools/puzzles/build.py cands-*.jsonl > web/public/puzzles/library.json
```

`web/src/puzzles/library.test.ts` checks every stored answer against the app's own move rules.

### Phones: install it as an app

The hosted app is a Progressive Web App. Open it in Chrome on Android and tap **Install** (or the
menu's *Add to Home screen*); on iPhone open it in Safari, tap Share, then **Add to Home Screen**.
It then opens full screen with its own icon, like a native app. The app and the puzzle library are
cached (`web/public/sw.js`), so puzzles, the library and saved reviews work offline.

There are also real Android and iPhone apps (Capacitor, in `mobile/`), see
[mobile/README.md](mobile/README.md). GitHub builds an installable Android APK on every change.

### Offline engine

When the server's engine can't be reached (no signal, or the server is down), the app uses
wildbg on the device instead (`web/src/offline/`, WebAssembly in a Web Worker, MIT/Apache).
It plays every game as a money game, so it's rougher on match play and the cube. Reviews made
with it are marked, and checked again by gnubg once the server answers.

### Everything else

- **Playing Monty:** sounds and moving checkers, a rematch button, hints, and four characters
  with their own styles (Careful Cara, Reckless Rex, Back-game Bella, Racing Ray).
- **Reviews:** a winning-chances graph, a link to open any position in the analysis board, and
  your mistakes become puzzles (`#/puzzles/mine`).
- **Progress** (`#/progress`): accuracy and puzzle rating charts, results by opponent, and a
  coaching report that finds the kinds of positions that cost you most.
- **Analysis board** (`#/analyse`): set up any position, paste a Position ID, XGID or link, ask
  for the best move or cube action, and share it as a link.
- **Friends** (`#/friends`): friends list, challenges, chat in games, clocks (blitz, standard,
  daily), rated matches with FIBS-style ratings, a ladder and matchmaking. Turn reminders by web
  push (`server/push.mjs`, RFC 8291/8292 with node:crypto only).
- **Accounts** (`#/account`): passkeys (WebAuthn, `server/passkeys.mjs`), PIN or password,
  download your data, delete your account. Privacy notice at `/privacy.html`.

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

## Hosting it for friends

`server/server.mjs` is a small Node server (no npm dependencies, Node 22+) for the hosted app. It:

- serves the built web app,
- handles accounts: username and a 4-digit PIN (5 wrong PINs lock the account for 15 minutes, doubling each time after that, up to a day), and signing up needs the invite code in `INVITE_CODE`,
- saves each player's game history and reviews in SQLite (`DATA_DIR/app.db`),
- forwards `/engine/*` to gnubg for signed-in players only,
- starts gnubg itself as a separate, unmodified process (`ENGINE_CMD`) and restarts it if it stops.

Running locally with `npm run dev` has no server, so there's no sign-in and history stays in the browser,
as before.

The `Dockerfile` at the repo root builds everything into one image. To deploy on [Fly.io](https://fly.io):

```
fly launch --no-deploy --copy-config   # pick an app name; keep the volume mount
fly volumes create bgc_data --size 1
fly secrets set INVITE_CODE=choose-something
fly deploy
```

After that first deploy, every merge to `main` deploys itself: create a token with
`fly tokens create deploy -x 999999h` and add it to the GitHub repository as the Actions secret
`FLY_API_TOKEN` (`.github/workflows/deploy.yml`). Until the secret exists, the workflow only runs the tests.

The machine stops when nobody is playing and starts again on the next visit, which takes a few seconds.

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

The server has its own tests (accounts, passkeys, friend games, ratings, clocks, push):

```
cd web && npm run test:server
```

The move generator has also been checked against gnubg on 1,585 positions from
random games. Both produced exactly the same set of legal moves every time.
