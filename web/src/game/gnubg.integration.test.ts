// Run with: ENGINE_TEST=1 npm test  (engine must be listening on :8765)
import { it, expect } from 'vitest'
import { initialPosition, legalPlays, positionKey, other, type Player, type Position } from './rules'
it.runIf(process.env.ENGINE_TEST)('matches gnubg legal moves on random games (needs the engine running)', async () => {
  let mismatches = 0, checked = 0
  for (let g = 0; g < 15; g++) {
    let pos: Position = initialPosition(); let p: Player = 0
    for (let t = 0; t < 200; t++) {
      const dice: [number, number] = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]
      const plays = legalPlays(pos, p, dice)
      const r = await fetch('http://localhost:8765/moves', { method: 'POST', body: JSON.stringify({ board: [pos[other(p)], pos[p]], dice, plies: 0 }) })
      const d = await r.json()
      const mine = new Set(plays.filter(x=>x.steps.length).map((x) => positionKey([x.position[other(p)], x.position[p]] as Position)))
      const theirs = new Set((d.moves ?? []).map((m: { board: Position }) => positionKey(m.board)))
      checked++
      if (mine.size !== theirs.size || [...mine].some((k) => !theirs.has(k))) { mismatches++; if (mismatches < 4) console.log('MISMATCH', JSON.stringify(pos), p, dice, mine.size, theirs.size, d.error) }
      const pick = plays[Math.floor(Math.random() * plays.length)]
      pos = pick.position
      if (pos[p].reduce((a, b) => a + b, 0) === 0) break
      p = other(p)
    }
  }
  console.log('checked', checked, 'mismatches', mismatches)
  expect(mismatches).toBe(0)
}, 120000)
