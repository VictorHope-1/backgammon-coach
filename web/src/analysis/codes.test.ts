import { describe, expect, it } from 'vitest'
import { initialPosition, type Position } from '../game/rules'
import { parseAny, parsePositionId, parseShareCode, parseXgid, positionId, shareCode, toXgid } from './codes'

describe('position codes', () => {
  it('matches gnubg for the starting position', () => {
    expect(positionId(initialPosition())).toBe('4HPwATDgc/ABMA')
  })

  it('matches gnubg for a lopsided position', () => {
    // from gnubg.positionid: opponent = start, player on roll = one on the bar
    const me = [0, 1, 0, 0, 0, 4, 0, 3, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1]
    const opp = [0, 0, 0, 0, 0, 5, 0, 3, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0]
    const pos: Position = [me, opp]
    expect(positionId(pos)).toBe('4HPwATDCc/ABUA')
    expect(parsePositionId('4HPwATDCc/ABUA')).toEqual(pos)
  })

  it('reads the XGID of the starting position', () => {
    const s = parseXgid('XGID=-b----E-C---eE---c-e----B-:0:0:1:52:0:0:0:0:10')!
    expect(s.pos).toEqual(initialPosition())
    expect(s.dice).toEqual([5, 2])
    expect(toXgid(s)).toBe('XGID=-b----E-C---eE---c-e----B-:0:0:1:52:0:0:0:0:10')
  })

  it('turns the board round when the other side is on roll', () => {
    const s = parseXgid('XGID=-b----E-C---eE---c-e----B-:1:1:-1:00:2:0:0:5:10')!
    expect(s.score).toEqual([0, 2])
    expect(s.cube).toEqual({ value: 2, owner: 1 })
    expect(s.length).toBe(5)
  })

  it('round-trips a share code and a pasted link', () => {
    const s = { pos: initialPosition(), dice: [3, 1] as [number, number], cube: { value: 2, owner: 0 as const }, length: 7, score: [2, 4] as [number, number], crawford: false }
    expect(parseShareCode(shareCode(s))).toEqual(s)
    expect(parseAny(`https://x.dev/#/analyse/${encodeURIComponent(shareCode(s))}`)).toEqual(s)
    expect(parseAny('Position ID: 4HPwATDgc/ABMA Match ID: cAkAAAAAAAAA')?.pos).toEqual(initialPosition())
  })
})
