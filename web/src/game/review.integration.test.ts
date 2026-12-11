// Run with: ENGINE_TEST=1 npm test  (engine must be listening on :8765)
import { expect, it } from 'vitest'
import { currentPlays, newMatch, openingRoll, playMove, roll, type MatchState } from './match'
import { reviewGame, type ReviewEngine } from './review'

const BASE = 'http://localhost:8765'
const engine: ReviewEngine = {
  moves: (ctx, dice) => fetch(`${BASE}/moves`, { method: 'POST', body: JSON.stringify({ ...ctx, dice, plies: 2 }) }).then((r) => r.json()).then((d) => d.moves),
  cube: (ctx) => fetch(`${BASE}/cube`, { method: 'POST', body: JSON.stringify({ ...ctx, plies: 2 }) }).then((r) => r.json()),
}

it.runIf(process.env.ENGINE_TEST)('reviews a whole game played with random moves', async () => {
  let m: MatchState = openingRoll(newMatch(5))
  for (let t = 0; t < 400 && m.game.phase !== 'gameOver' && m.game.phase !== 'matchOver'; t++) {
    if (m.game.phase === 'preRoll') m = roll(m)
    const plays = currentPlays(m)
    m = playMove(m, plays[Math.floor(Math.random() * plays.length)])
  }
  const r = await reviewGame(m.game, 5, engine)
  const moves = r.decisions.filter((d) => d.kind === 'move')
  expect(moves.length).toBeGreaterThan(10)
  const errors = moves.filter((d) => d.label === 'mistake' || d.label === 'blunder')
  expect(errors.length).toBeGreaterThan(0) // random play makes plenty
  for (const d of moves) expect(d.loss).toBeGreaterThanOrEqual(0)
  const cube = r.decisions.filter((d) => d.kind === 'cube')
  expect(cube.length).toBeGreaterThan(0)
}, 120_000)
