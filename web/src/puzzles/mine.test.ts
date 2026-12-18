import { describe, expect, it } from 'vitest'
import { initialPosition } from '../game/rules'
import { emptySummary, type ReviewedDecision } from '../game/review'
import type { HistoryGame } from '../history'
import { mistakePuzzles } from './mine'

const start = initialPosition()
const move: ReviewedDecision = {
  index: 3,
  player: 0,
  kind: 'move',
  position: start,
  dice: [3, 1],
  cube: { value: 1, owner: -1 },
  score: [0, 0],
  played: '24/21 6/5',
  best: '8/5 6/5',
  loss: 0.12,
  label: 'mistake',
  // saved reviews keep only the text and numbers of the alternatives
  alternatives: [
    { text: '8/5 6/5', equity: 0.15, loss: 0 },
    { text: '24/21 6/5', equity: 0.03, loss: 0.12 },
  ],
  bestProbs: [0.55, 0.15, 0, 0.1, 0],
}
const take: ReviewedDecision = {
  ...move,
  index: 9,
  kind: 'response',
  dice: undefined,
  played: 'Pass',
  best: 'Take',
  loss: 0.3,
  label: 'blunder',
  cubeProbs: [0.7, 0.2, 0, 0.05, 0],
  alternatives: [
    { text: 'Take', equity: -0.7, loss: 0 },
    { text: 'Pass', equity: -1, loss: 0.3 },
  ],
}
const game = (decisions: ReviewedDecision[]): HistoryGame =>
  ({ id: 'm1:1', matchId: 'm1', matchLength: 5, number: 1, savedAt: 1, score: [0, 0], game: {} as never, review: { game: 1, decisions, summary: [emptySummary(), emptySummary()] } }) as HistoryGame

describe('your mistakes as puzzles', () => {
  it('rebuilds a checker-play puzzle from a saved review', () => {
    const [m] = mistakePuzzles([game([move])])
    expect(m.puzzle.kind).toBe('move')
    if (m.puzzle.kind !== 'move') return
    expect(m.puzzle.moves[0].text).toBe('8/5 6/5')
    expect(m.puzzle.moves[0].position[0][4]).toBe(2) // two checkers on the 5-point
    expect(m.puzzle.moves[0].probs[0]).toBe(0.55)
  })

  it('turns a wrong pass into a take puzzle from the doubler side', () => {
    const [m] = mistakePuzzles([game([take])])
    expect(m.puzzle.kind).toBe('take')
    if (m.puzzle.kind === 'move') return
    expect(m.puzzle.answer).toBe('take')
    expect(m.puzzle.eval.doubleTake).toBeCloseTo(0.7)
    expect(m.puzzle.eval.doublePass).toBeCloseTo(1)
  })

  it('skips small errors and the opponent', () => {
    expect(mistakePuzzles([game([{ ...move, loss: 0.05, label: 'inaccuracy' }, { ...move, player: 1 }])])).toHaveLength(0)
  })
})
