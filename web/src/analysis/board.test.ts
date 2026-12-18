import { describe, expect, it } from 'vitest'
import { initialPosition, type Position } from '../game/rules'
import { editPoint, swapSides } from './Analysis'

const empty = (): Position => [new Array(25).fill(0), new Array(25).fill(0)]

describe('setting up a position', () => {
  it('adds checkers of either colour on the right point', () => {
    let p = editPoint(empty(), 6, 0)
    p = editPoint(p, 6, 0)
    p = editPoint(p, 19, 1)
    expect(p[0][5]).toBe(2)
    expect(p[1][5]).toBe(1) // their 6-point is our 19-point
  })
  it('replaces the other colour and never goes past 15', () => {
    let p = editPoint(empty(), 6, 0)
    p = editPoint(p, 6, 1)
    expect(p[0][5]).toBe(0)
    expect(p[1][18]).toBe(1)
    expect(editPoint(initialPosition(), 3, 0)[0][2]).toBe(0)
  })
  it('puts checkers on the bar and removes them', () => {
    const p = editPoint(empty(), 25, 1)
    expect(p[1][24]).toBe(1)
    expect(editPoint(p, 25, 'erase')[1][24]).toBe(0)
  })
  it('swaps sides with the score and cube', () => {
    const s = swapSides({ pos: initialPosition(), dice: null, cube: { value: 2, owner: 0 }, length: 5, score: [3, 1], crawford: false })
    expect(s.score).toEqual([1, 3])
    expect(s.cube.owner).toBe(1)
  })
})
