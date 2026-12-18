import { describe, expect, it } from 'vitest'
import { newMatch, openingRoll, roll } from './match'
import { chargeClock, flagged, newClock, ratingChanges, timeLeft, winChance } from './online'

describe('match clock', () => {
  it('takes only the time beyond the delay off the reserve', () => {
    const m = newMatch(3)
    let c = newClock('blitz', 3, 0)!
    expect(c.reserve).toEqual([180_000, 180_000])
    const started = openingRoll(m, () => [6, 1]) // player 0 moves first
    c = chargeClock(c, 1000, started)
    expect(c.running).toBe(0)
    expect(timeLeft(c, 0, 1000 + 5000).reserve).toBe(180_000) // inside the 8 s delay
    expect(timeLeft(c, 0, 1000 + 18_000).reserve).toBe(170_000)
    expect(flagged(c, 1000 + 8000 + 180_000 + 1)).toBe(0)
    expect(flagged(c, 1000 + 8000 + 180_000)).toBe(null)
  })
  it('stops between games and on the opponent', () => {
    const m = newMatch(1)
    const c = chargeClock(newClock('standard', 1, 0)!, 0, m)
    expect(c.running).toBe(null) // opening roll: either player can act
    const r = roll({ ...m, game: { ...m.game, phase: 'preRoll', turn: 1 } })
    expect(chargeClock(c, 5, r).running).toBe(1)
  })
})

describe('ratings', () => {
  it('favours the higher rated player more in longer matches', () => {
    expect(winChance(1600, 1500, 1)).toBeGreaterThan(0.5)
    expect(winChance(1600, 1500, 9)).toBeGreaterThan(winChance(1600, 1500, 1))
    expect(winChance(1500, 1500, 5)).toBeCloseTo(0.5)
  })
  it('moves even players by 2 * sqrt(N), faster when new', () => {
    const [w, l] = ratingChanges(1500, 1500, 4, [1000, 1000])
    expect(w).toBeCloseTo(4)
    expect(l).toBeCloseTo(-4)
    expect(ratingChanges(1500, 1500, 4, [0, 1000])[0]).toBeCloseTo(20)
  })
})
