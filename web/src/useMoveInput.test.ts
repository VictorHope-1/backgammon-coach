import { describe, expect, test } from 'vitest'
import { legalSequences, type Position } from './game/rules'
import { targetsFor } from './useMoveInput'

const side = (pts: Record<number, number>) => {
  const s = new Array(25).fill(0)
  for (const [p, n] of Object.entries(pts)) s[Number(p) - 1] = n
  return s
}

describe('tap to move', () => {
  test('bearing off from the 3 with 4-1 uses the 4 and keeps the 1', () => {
    // the position from Victor's game: checkers on 3, 2 and two on 1
    const pos: Position = [side({ 3: 1, 2: 1, 1: 2 }), side({ 24: 4, 23: 4, 22: 4, 19: 1 })]
    const seqs = legalSequences(pos, 0, [4, 1])
    const off = targetsFor(seqs, 0, 3).get(0)!
    expect(off).toHaveLength(1)
    expect(off[0]).toMatchObject({ from: 3, to: 0, die: 4 })
  })

  test('a two-dice move with one checker is still offered when one die cannot reach', () => {
    const pos: Position = [side({ 13: 15 }), side({ 13: 15 })]
    const seqs = legalSequences(pos, 0, [6, 5])
    const t = targetsFor(seqs, 0, 13)
    expect(t.get(7)).toHaveLength(1)
    expect(t.get(8)).toHaveLength(1)
    expect(t.get(2)).toHaveLength(2)
  })
})
