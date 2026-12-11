import { describe, expect, it } from 'vitest'
import { blots, explain, primeLength, shotsAgainst } from './explain'
import type { ReviewedDecision } from './review'
import { initialPosition, initialSide, type Position } from './rules'

const side = (pts: Record<number, number>, bar = 0) => {
  const s = new Array(25).fill(0)
  for (const [pt, n] of Object.entries(pts)) s[Number(pt) - 1] = n
  s[24] = bar
  return s
}

describe('position features', () => {
  it('finds no blots or shots at the start', () => {
    const pos = initialPosition()
    expect(blots(pos, 0)).toEqual([])
    expect(shotsAgainst(pos, 0)).toBe(0)
  })

  it('counts direct shots at a blot five away', () => {
    // my blot on my 7-point (the opponent's 18-point); one opponent checker on its 23-point, 5 pips away
    const pos: Position = [side({ 7: 1, 6: 14 }), side({ 23: 1, 6: 14 })]
    expect(blots(pos, 0)).toEqual([7])
    // direct 5s (11 rolls) plus 4-1 and 3-2 (4 rolls) = 15
    expect(shotsAgainst(pos, 0)).toBe(15)
  })

  it('measures primes', () => {
    expect(primeLength([side({ 4: 2, 5: 2, 6: 2, 7: 2, 8: 2, 13: 5 }), initialSide()], 0)).toBe(5)
  })
})

describe('explain', () => {
  it('mentions the point made and the winning chances', () => {
    const before = initialPosition()
    const best: Position = [side({ 24: 2, 13: 5, 8: 2, 6: 4, 5: 2 }), initialSide()] // 8/5 6/5
    const played: Position = [side({ 24: 2, 13: 4, 10: 1, 8: 3, 6: 5 }).map((x, i) => (i === 22 ? 0 : x)), initialSide()]
    played[0][23] = 1
    played[0][22] = 1 // 24/23 13/10
    const d: ReviewedDecision = {
      index: 0, player: 0, kind: 'move', position: before, dice: [3, 1], cube: { value: 1, owner: -1 }, score: [0, 0],
      played: '24/23 13/10', best: '8/5 6/5', loss: 0.1, label: 'mistake', playedPosition: played, bestPosition: best,
      alternatives: [], playedProbs: [0.497, 0.137, 0.008, 0.14, 0.007], bestProbs: [0.551, 0.174, 0.013, 0.124, 0.005],
    }
    const notes = explain(d).join(' ')
    expect(notes).toContain('makes the 5-point')
    expect(notes).toContain('Winning chances: 55% with the best move, 50% with yours')
    expect(notes).toMatch(/hit with \d+ of 36 rolls|leaves no shots/)
  })

  it('explains a wrong pass', () => {
    const d = {
      index: 0, player: 0, kind: 'response', position: initialPosition(), cube: { value: 1, owner: -1 }, score: [0, 0],
      played: 'Pass', best: 'Take', loss: 0.2, label: 'blunder', alternatives: [], cubeProbs: [0.7, 0.1, 0, 0.02, 0], cubeText: 'Double, take',
    } as ReviewedDecision
    expect(explain(d).join(' ')).toMatch(/win about 30%.*enough to take/)
  })
})
