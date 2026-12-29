import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bracketOrder, knockoutFirstRound, knockoutNext, knockoutRounds, knockoutWinner, roundRobin, standings } from '../tournament.mjs'

test('bracket order keeps top seeds apart', () => {
  assert.deepEqual(bracketOrder(8), [1, 8, 4, 5, 2, 7, 3, 6])
})

test('knockout with byes: 5 players', () => {
  const r1 = knockoutFirstRound([1, 2, 3, 4, 5])
  assert.equal(knockoutRounds(5), 3)
  assert.equal(r1.length, 4)
  const byes = r1.filter((m) => m.b === null)
  assert.equal(byes.length, 3)
  assert.deepEqual(byes.map((m) => m.winner).sort(), [1, 2, 3])
  // two byes never meet straight away in round 2 unless they must; here 4 v 5 is the only real match
  const real = r1.find((m) => m.b !== null)
  assert.deepEqual([real.a, real.b].sort(), [4, 5])
})

test('knockout plays through to a winner', () => {
  const players = [10, 20, 30, 40]
  let matches = knockoutFirstRound(players)
  const rounds = knockoutRounds(players.length)
  assert.equal(knockoutNext(matches, rounds).length, 0)
  for (const m of matches) m.winner = Math.min(m.a, m.b)
  const next = knockoutNext(matches, rounds)
  assert.equal(next.length, 1)
  assert.deepEqual([next[0].a, next[0].b].sort(), [10, 20])
  matches = [...matches, ...next]
  assert.equal(knockoutNext(matches, rounds).length, 0) // not made twice
  next[0].winner = 20
  assert.equal(knockoutWinner(matches, rounds), 20)
})

test('round robin: everyone meets once', () => {
  for (const n of [2, 3, 4, 5, 6, 8]) {
    const ids = Array.from({ length: n }, (_, i) => i + 1)
    const ms = roundRobin(ids)
    assert.equal(ms.length, (n * (n - 1)) / 2)
    const pairs = new Set(ms.map((m) => [m.a, m.b].sort().join('-')))
    assert.equal(pairs.size, ms.length)
    // nobody twice in one round
    for (const r of new Set(ms.map((m) => m.round))) {
      const inRound = ms.filter((m) => m.round === r).flatMap((m) => [m.a, m.b])
      assert.equal(new Set(inRound).size, inRound.length)
    }
  }
})

test('standings: wins, then head to head', () => {
  const ms = roundRobin([1, 2, 3])
  const win = (a, b) => (ms.find((m) => (m.a === a && m.b === b) || (m.a === b && m.b === a)).winner = a)
  win(1, 2)
  win(2, 3)
  win(3, 1)
  // all on one win: falls to points
  const pts = new Map([[`${ms[0].round}:${ms[0].slot}:3`, 5]])
  assert.equal(standings([1, 2, 3], ms).length, 3)
  const t = standings([1, 2, 3, 4], [...ms, { round: 9, slot: 0, a: 4, b: 1, winner: 1 }], pts)
  assert.equal(t[0].id, 1) // two wins
  assert.equal(t.at(-1).id, 4)
})
