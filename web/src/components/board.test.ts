import { describe, expect, it } from 'vitest'
import { initialPosition, legalSequences, positionKey, applyStep, type Position } from '../game/rules'
import { slidesBetween } from './Board'

describe('checker slides', () => {
  it('pairs each moved checker with where it lands', () => {
    const before = initialPosition()
    // 31: 8/5 6/5 makes the 5-point
    const play = legalSequences(before, 0, [3, 1]).find((p) => positionKey(p.position) === positionKey(applyStep(applyStep(before, 0, 8, 5).pos, 0, 6, 5).pos))!
    const slides = slidesBetween(before, play.position)
    expect(slides.map((s) => s.key).sort()).toEqual(['5-0', '5-1'])
  })

  it('sends a hit checker to the bar', () => {
    const before: Position = [new Array(25).fill(0), new Array(25).fill(0)]
    before[0][12] = 1 // my 13-point
    before[1][17] = 1 // their 18-point = my 7-point
    const after = applyStep(before, 0, 13, 7).pos
    const keys = slidesBetween(before, after).map((s) => s.key)
    expect(keys).toContain('bar1')
    expect(keys).toContain('7-0')
  })

  it('ignores a whole new position', () => {
    const a = initialPosition()
    const b: Position = [new Array(25).fill(0), a[1]]
    b[0][0] = 15
    expect(slidesBetween(a, b).length).toBe(0)
  })
})
