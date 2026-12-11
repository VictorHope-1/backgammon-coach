import { describe, expect, it } from 'vitest'
import { initialPosition, legalPlays, legalSequences, winKind, type Position } from './rules'

const empty = () => new Array(25).fill(0)

describe('legal moves', () => {
  it('opening 31 has 16 distinct plays (matches gnubg)', () => {
    expect(legalPlays(initialPosition(), 0, [3, 1]).length).toBe(16)
  })

  it('must enter from the bar first', () => {
    const pos = initialPosition()
    pos[0][23] = 1
    pos[0][24] = 1
    const plays = legalSequences(pos, 0, [6, 5])
    for (const p of plays) expect(p.steps[0].from).toBe(25)
  })

  it('blocked bar entry means no move', () => {
    const me = empty()
    me[24] = 1
    me[5] = 14
    const opp = empty()
    for (let i = 0; i < 6; i++) opp[i] = 2 // opponent's home board = my entry points 19..24
    opp[23] = 3
    const plays = legalSequences([me, opp] as Position, 0, [3, 4])
    expect(plays).toEqual([{ steps: [], position: [me, opp] }])
  })

  it('must play the larger die when only one can be played', () => {
    const me = empty()
    me[12] = 1 // single checker on 13
    me[0] = 14
    const opp = empty()
    // block 13-6=7 after first die and 13-2-6 etc. Set up: 6 is playable alone, 2 then 6 blocked
    opp[24 - 11] = 2 // blocks my 11 (13-2)
    opp[24 - 5] = 2 // blocks my 5 (7-2)
    opp[24 - 1] = 2 // blocks my 1? (keeps my 1 point) - irrelevant
    const seqs = legalSequences([me, opp] as Position, 0, [6, 2])
    for (const s of seqs) expect(s.steps.some((st) => st.die === 6)).toBe(true)
  })

  it('bears off with a higher die only from the highest point', () => {
    const me = empty()
    me[2] = 1 // 3-point
    me[0] = 1 // 1-point
    const opp = empty()
    opp[23] = 15
    const plays = legalPlays([me, opp] as Position, 0, [6, 5])
    expect(plays.some((p) => p.position[0].every((x) => x === 0))).toBe(true)
  })

  it('doubles use four moves', () => {
    const seq = legalSequences(initialPosition(), 0, [6, 6])
    expect(Math.max(...seq.map((s) => s.steps.length))).toBe(4)
  })
})

describe('win kinds', () => {
  it('gammon and backgammon', () => {
    const w = empty()
    const l = empty()
    l[5] = 15
    expect(winKind([w, l] as Position, 0)).toBe(2)
    l[5] = 14
    l[20] = 1 // in winner's home board
    expect(winKind([w, l] as Position, 0)).toBe(3)
    l[20] = 0
    expect(winKind([w, l] as Position, 0)).toBe(1)
  })
})
