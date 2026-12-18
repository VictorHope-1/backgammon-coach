import { describe, expect, it } from 'vitest'
import type { GameReview, ReviewedDecision } from '../game/review'
import { emptySummary } from '../game/review'
import { winSeries } from './WinGraph'

const base = { index: 0, position: [[], []], cube: { value: 1, owner: -1 }, score: [0, 0], played: '', best: '', loss: 0, alternatives: [] } as unknown as ReviewedDecision

describe('win graph', () => {
  it('turns each decision into your winning chance', () => {
    const review: GameReview = {
      game: 1,
      summary: [emptySummary(), emptySummary()],
      decisions: [
        { ...base, kind: 'move', player: 0, label: 'best', playedProbs: [0.6, 0, 0, 0, 0] },
        { ...base, kind: 'move', player: 1, label: 'good', playedProbs: [0.7, 0, 0, 0, 0] },
        { ...base, kind: 'move', player: 1, label: 'forced' },
        { ...base, kind: 'cube', player: 1, label: 'best', cubeProbs: [0.8, 0, 0, 0, 0] },
        { ...base, kind: 'response', player: 0, label: 'best', cubeProbs: [0.75, 0, 0, 0, 0] },
      ],
    }
    const s = winSeries(review).map((v) => Math.round((v ?? 0) * 100))
    expect(s).toEqual([60, 30, 30, 20, 25])
  })
})
