import { describe, expect, it } from 'vitest'
import { currentPlays, type Dice, type MatchState } from './match'
import { applyAction, flipMatch, isCode, matchFor, needsAction, newOnlineMatch, normaliseCode, type OnlineAction } from './online'
import { pipCount } from './rules'

const fixed = (...rolls: Dice[]) => {
  let i = 0
  return () => rolls[i++ % rolls.length]
}

describe('friend games', () => {
  it('starts with either player rolling, and the higher die moves first', () => {
    let m = newOnlineMatch('abc', 5)
    expect(m.id).toBe('friend-abc')
    m = applyAction(m, 1, { type: 'start' }, fixed([2, 5]))
    expect(m.game.turn).toBe(1)
    expect(m.game.phase).toBe('moving')
    expect(() => applyAction(m, 0, { type: 'start' }, fixed([1, 2]))).toThrow(/already started/)
  })

  it('refuses moves out of turn and illegal moves', () => {
    let m = applyAction(newOnlineMatch('a', 5), 0, { type: 'start' }, fixed([6, 1]))
    expect(m.game.turn).toBe(0)
    expect(() => applyAction(m, 1, { type: 'move', steps: [{ from: 13, to: 7 }, { from: 8, to: 7 }] }, fixed([1, 1]))).toThrow(/not your turn/)
    expect(() => applyAction(m, 0, { type: 'move', steps: [{ from: 13, to: 6 }] }, fixed([1, 1]))).toThrow(/not legal/)
    m = applyAction(m, 0, { type: 'move', steps: [{ from: 13, to: 7 }, { from: 8, to: 7 }] }, fixed([1, 1]))
    expect(m.game.turn).toBe(1)
    expect(m.game.phase).toBe('preRoll')
    expect(() => applyAction(m, 0, { type: 'roll' }, fixed([1, 2]))).toThrow(/not your turn/)
  })

  it('only the other player answers a double', () => {
    let m = applyAction(newOnlineMatch('a', 5), 0, { type: 'start' }, fixed([6, 1]))
    m = applyAction(m, 0, { type: 'move', steps: [{ from: 13, to: 7 }, { from: 8, to: 7 }] }, fixed([1, 1]))
    m = applyAction(m, 1, { type: 'double' }, fixed([1, 1]))
    expect(needsAction(m, 0)).toBe(true)
    expect(needsAction(m, 1)).toBe(false)
    expect(() => applyAction(m, 1, { type: 'take' }, fixed([1, 1]))).toThrow(/no double/)
    m = applyAction(m, 0, { type: 'take' }, fixed([1, 1]))
    expect(m.game.cube).toEqual({ value: 2, owner: 0 })
  })

  it('flipping swaps the players and flipping back gives the original', () => {
    let m = applyAction(newOnlineMatch('a', 5), 0, { type: 'start' }, fixed([6, 1]))
    m = applyAction(m, 0, { type: 'move', steps: [{ from: 13, to: 7 }, { from: 8, to: 7 }] }, fixed([1, 1]))
    const f = flipMatch(m)
    expect(f.game.turn).toBe(0)
    expect(f.game.pos[0]).toEqual(m.game.pos[1])
    expect(f.game.openingDice).toEqual([1, 6])
    expect(f.game.log[1].player).toBe(1)
    expect(flipMatch(f)).toEqual(m)
    expect(matchFor(m, 0)).toBe(m)
  })

  it('plays whole random matches through the server rules', () => {
    for (let n = 0; n < 20; n++) {
      let m: MatchState = newOnlineMatch(`r${n}`, 3)
      const dice = () => [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)] as Dice
      for (let step = 0; step < 5000 && m.game.phase !== 'matchOver'; step++) {
        const g = m.game
        let seat = g.turn
        let a: OnlineAction
        if (g.phase === 'opening') a = { type: 'start' }
        else if (g.phase === 'gameOver') a = { type: 'next' }
        else if (g.phase === 'doubled') {
          seat = g.turn === 0 ? 1 : 0
          a = { type: Math.random() < 0.5 ? 'take' : 'drop' }
        } else if (g.phase === 'preRoll') a = { type: Math.random() < 0.05 ? 'double' : 'roll' }
        else {
          const plays = currentPlays(m)
          a = { type: 'move', steps: plays[Math.floor(Math.random() * plays.length)].steps }
        }
        try {
          m = applyAction(m, seat, a, dice)
        } catch (e) {
          if (a.type === 'double') m = applyAction(m, seat, { type: 'roll' }, dice)
          else throw e
        }
        expect(pipCount(m.game.pos[0])).toBeGreaterThanOrEqual(0)
      }
      expect(m.game.phase).toBe('matchOver')
      expect(Math.max(...m.score)).toBe(3)
    }
  })

  it('tidies typed codes', () => {
    expect(normaliseCode(' abc-d2f ')).toBe('ABCD2F')
    expect(isCode('ABCD2F')).toBe(true)
    expect(isCode('ABCD0F')).toBe(false)
  })
})
