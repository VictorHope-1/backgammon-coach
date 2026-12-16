import { describe, expect, it } from 'vitest'
import { canDouble, currentPlays, double, drop, newMatch, nextGame, openingRoll, playMove, roll, take, whyNoDouble } from './match'

describe('match flow', () => {
  it('opening roll gives the higher die the first move', () => {
    const m = openingRoll(newMatch(5), () => [2, 5])
    expect(m.game.turn).toBe(1)
    expect(m.game.phase).toBe('moving')
  })

  it('double, take, then cube belongs to the taker', () => {
    let m = openingRoll(newMatch(5), () => [6, 1])
    m = playMove(m, currentPlays(m)[0])
    expect(canDouble(m)).toBe(true) // bot (player 1) to act, cube centred
    m = double(m)
    m = take(m)
    expect(m.game.cube).toEqual({ value: 2, owner: 0 })
    expect(canDouble(m)).toBe(false) // bot no longer owns the cube
    m = roll(m, [3, 2])
    expect(m.game.phase).toBe('moving')
  })

  it('drop ends the game for the cube value and sets up Crawford', () => {
    let m = openingRoll(newMatch(3), () => [6, 1])
    m = playMove(m, currentPlays(m)[0])
    m = double(m)
    m = take(m) // cube 2 owned by human
    m = roll(m, [3, 1])
    m = playMove(m, currentPlays(m)[0])
    m = double(m) // human redoubles to 4
    m = drop(m) // bot drops, human wins 2
    expect(m.score).toEqual([2, 0])
    m = nextGame(m)
    expect(m.game.crawford).toBe(true)
    m = openingRoll(m, () => [4, 2])
    m = playMove(m, currentPlays(m)[0])
    expect(canDouble(m)).toBe(false) // no doubling in the Crawford game
    expect(whyNoDouble(m)).toMatch(/Crawford/)
  })

  it('the human can double before rolling with a centred cube', () => {
    let m = openingRoll(newMatch(5), () => [1, 6]) // bot opens
    m = playMove(m, currentPlays(m)[0])
    expect(m.game.turn).toBe(0)
    expect(canDouble(m)).toBe(true)
    expect(whyNoDouble(m)).toBeNull()
    m = double(m)
    expect(m.game.phase).toBe('doubled')
  })

  it('says why a double is not allowed', () => {
    let m = openingRoll(newMatch(1), () => [1, 6])
    m = playMove(m, currentPlays(m)[0])
    expect(canDouble(m)).toBe(false)
    expect(whyNoDouble(m)).toMatch(/1-point/)
  })
})

describe('abandoning', () => {
  it('ends the match but keeps the current game log for review', async () => {
    const { abandonMatch } = await import('./match')
    let m = openingRoll(newMatch(5), () => [6, 1])
    m = playMove(m, currentPlays(m)[0])
    m = abandonMatch(m)
    expect(m.abandoned).toBe(true)
    expect(m.game.phase).toBe('matchOver')
    expect(m.winner).toBeUndefined()
    expect(m.game.log.length).toBe(2)
  })
})
