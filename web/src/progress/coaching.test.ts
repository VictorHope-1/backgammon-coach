import { describe, expect, it } from 'vitest'
import { emptySummary, type ReviewedDecision } from '../game/review'
import { initialPosition, type Position } from '../game/rules'
import type { HistoryGame } from '../history'
import { buildReport } from './coaching'

const race = (): Position => {
  const me = new Array(25).fill(0)
  const opp = new Array(25).fill(0)
  me[5] = 8
  me[7] = 7
  opp[5] = 8
  opp[7] = 7
  return [me, opp]
}
const dec = (over: Partial<ReviewedDecision>): ReviewedDecision =>
  ({ index: 0, player: 0, kind: 'move', position: initialPosition(), dice: [3, 1], cube: { value: 1, owner: -1 }, score: [0, 0], played: 'x', best: 'y', loss: 0, label: 'best', alternatives: [], ...over }) as ReviewedDecision
const game = (decisions: ReviewedDecision[]): HistoryGame =>
  ({ id: 'g', matchId: 'm', matchLength: 5, number: 1, savedAt: 1, score: [0, 0], game: {} as never, review: { game: 1, decisions, summary: [emptySummary(), emptySummary()] } }) as HistoryGame

describe('coaching report', () => {
  it('finds the area that costs most and names the cube habit', () => {
    const ds: ReviewedDecision[] = []
    for (let i = 0; i < 30; i++) ds.push(dec({ position: race(), loss: 0.002, label: 'best' })) // fine in races
    for (let i = 0; i < 8; i++) ds.push(dec({ kind: 'response', played: 'Pass', best: 'Take', loss: 0.2, label: 'blunder' }))
    const r = buildReport([game(ds)])
    expect(r.weakSpots[0].key).toBe('taking')
    expect(r.weakSpots[0].title).toMatch(/pass doubles you could take/)
    expect(r.weakSpots[0].theme).toBe('take')
    expect(r.tendencies.badPasses).toBe(8)
    expect(r.strengths.map((a) => a.key)).toContain('race')
  })

  it('needs a few decisions before judging an area', () => {
    const r = buildReport([game([dec({ kind: 'cube', played: 'Double', best: 'No double', loss: 0.3, label: 'blunder' })])])
    expect(r.weakSpots).toHaveLength(0)
  })
})
