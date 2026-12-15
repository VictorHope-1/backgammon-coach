import { describe, expect, it } from 'vitest'
import { checkersLeft, legalPlays } from '../game/rules'
import { LESSONS } from './lessons'

describe('lessons', () => {
  it('every position has 15 checkers a side', () => {
    for (const l of LESSONS)
      for (const s of l.steps) {
        if (!s.pos) continue
        expect(checkersLeft(s.pos[0]), `${l.id}: ${s.title}`).toBe(15)
        expect(checkersLeft(s.pos[1]), `${l.id}: ${s.title}`).toBe(15)
      }
  })

  it('every try-it move can be solved, and is not solved before moving', () => {
    for (const l of LESSONS)
      for (const s of l.steps) {
        if (s.kind !== 'move') continue
        expect(s.goal(s.pos), `${l.id}: ${s.title}`).toBe(false)
        const plays = legalPlays(s.pos, 0, s.dice)
        expect(plays.some((p) => s.goal(p.position)), `${l.id}: ${s.title}`).toBe(true)
      }
  })

  it('quiz answers are valid options', () => {
    for (const l of LESSONS) for (const s of l.steps) if (s.kind === 'quiz') expect(s.options[s.answer]).toBeTruthy()
  })

  it('ends with the practice game', () => {
    expect(LESSONS.at(-1)?.practice).toBe(true)
  })
})
