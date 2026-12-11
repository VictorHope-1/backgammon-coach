import { describe, expect, it } from 'vitest'
import type { CubeEval, EngineMove } from '../engine'
import { currentPlays, double, newMatch, openingRoll, playMove, roll, take, drop, type MatchState } from './match'
import { labelFor, reviewGame, type ReviewEngine } from './review'
import { positionKey, type Position } from './rules'

describe('labelFor', () => {
  it('uses the agreed thresholds', () => {
    expect(labelFor(0)).toBe('best')
    expect(labelFor(0.02)).toBe('good')
    expect(labelFor(0.04)).toBe('inaccuracy')
    expect(labelFor(0.1)).toBe('mistake')
    expect(labelFor(0.16)).toBe('blunder')
  })
})

/** Fake engine: ranks legal plays in the order given, 0.05 apart; fixed cube numbers. */
function fakeEngine(cube: Partial<CubeEval>): ReviewEngine {
  return {
    async moves(ctx, dice) {
      // rebuild the plays from the context: board is [opponent, me]; treat "me" as player 0
      const pos: Position = [ctx.board[1], ctx.board[0]]
      const m: MatchState = { ...newMatch(5), game: { ...newMatch(5).game, pos, turn: 0, phase: 'moving', dice } }
      return currentPlays(m).map(
        (p, i): EngineMove => ({ move: `m${i}`, equity: -0.05 * i, eqdiff: -0.05 * i, probs: null, board: [p.position[1], p.position[0]] }),
      )
    },
    async cube() {
      return { optimal: 0, noDouble: 0, doubleTake: 0, doubleDrop: 1, recommendation: 0, text: '', probs: [], cubelessEquity: 0, ...cube }
    },
  }
}

describe('reviewGame', () => {
  it('labels checker plays by equity lost', async () => {
    let m = openingRoll(newMatch(5), () => [6, 1]) // player 0 moves first
    const plays = currentPlays(m)
    m = playMove(m, plays[3]) // 4th best in the fake ranking: lost 0.15
    const r = await reviewGame(m.game, 5, fakeEngine({}))
    expect(r.decisions).toHaveLength(1)
    const d = r.decisions[0]
    expect(d.kind).toBe('move')
    expect(d.played).toBe('m3')
    expect(d.best).toBe('m0')
    expect(d.loss).toBeCloseTo(0.15)
    expect(d.label).toBe('mistake')
    expect(positionKey(d.playedPosition!)).toBe(positionKey(plays[3].position))
    expect(positionKey(d.bestPosition!)).toBe(positionKey(plays[0].position))
    expect(r.summary[0].counts.mistake).toBe(1)
  })

  it('judges a missed double, and a wrong take', async () => {
    let m = openingRoll(newMatch(5), () => [6, 1])
    m = playMove(m, currentPlays(m)[0])
    m = roll(m, [3, 2]) // player 1 could have doubled but rolled
    m = playMove(m, currentPlays(m)[0])
    m = double(m) // player 0 doubles
    m = take(m) // player 1 takes
    // doubler's view: no double 0.6, double/take 0.9, double/pass 1.0 -> correct is double, take
    const r = await reviewGame(m.game, 5, fakeEngine({ noDouble: 0.6, doubleTake: 0.9, doubleDrop: 1 }))
    const cube = r.decisions.filter((d) => d.kind !== 'move')
    expect(cube.map((d) => [d.player, d.played, d.label])).toEqual([
      [1, 'No double', 'blunder'], // lost 0.3
      [0, 'Double', 'best'],
      [1, 'Take', 'best'],
    ])
  })

  it('flags a pass that should have been a take', async () => {
    let m = openingRoll(newMatch(5), () => [6, 1])
    m = playMove(m, currentPlays(m)[0])
    m = double(m)
    m = drop(m)
    const r = await reviewGame(m.game, 5, fakeEngine({ noDouble: 0.5, doubleTake: 0.7, doubleDrop: 1 }))
    const pass = r.decisions.find((d) => d.kind === 'response')!
    expect(pass.played).toBe('Pass')
    expect(pass.best).toBe('Take')
    expect(pass.loss).toBeCloseTo(0.3)
    expect(pass.label).toBe('blunder')
  })
})

describe('accuracy', () => {
  it('maps the performance rating onto 0-100', async () => {
    const { accuracy, performanceRating, ratingName } = await import('./review')
    expect(accuracy({ decisions: 10, totalLoss: 0 })).toBe(100)
    const s = { decisions: 100, totalLoss: 1 } // PR 5
    expect(performanceRating(s)).toBeCloseTo(5)
    expect(accuracy(s)).toBeCloseTo(88.2, 1)
    expect(ratingName(5)).toBe('Expert')
    expect(ratingName(4.9)).toBe('World class')
  })
})
