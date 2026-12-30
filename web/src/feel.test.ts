import { describe, expect, test } from 'vitest'
import { pointAt } from './components/Board'
import { legalSequences, type Position } from './game/rules'
import { dayKey, dayStreak, type Progress } from './puzzles/progress'
import { resumeTarget } from './resume'
import { plan } from './settings/reminders'
import { forcedPlay } from './useMoveInput'

const side = (pts: Record<number, number>) => {
  const s = new Array(25).fill(0)
  for (const [p, n] of Object.entries(pts)) s[Number(p) - 1] = n
  return s
}

describe('forced moves', () => {
  test('one checker left to bear off with any roll is forced', () => {
    const pos: Position = [side({ 2: 1 }), side({ 24: 15 })]
    expect(forcedPlay(legalSequences(pos, 0, [6, 5]))).toBeDefined()
  })
  test('the opening position is never forced', () => {
    const start = side({ 24: 2, 13: 5, 8: 3, 6: 5 })
    expect(forcedPlay(legalSequences([start, start], 0, [3, 1]))).toBeUndefined()
  })
  test('no legal move is not a forced move', () => {
    // on the bar against a closed board
    const me = side({ 6: 14 })
    me[24] = 1
    const them = side({ 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 24: 3 })
    expect(forcedPlay(legalSequences([me, them], 0, [6, 6]))).toBeUndefined()
  })
})

describe('board hit testing', () => {
  test('the tray and the bar', () => {
    expect(pointAt(940, 600)).toBe(0)
    expect(pointAt(430, 300)).toBe(25)
  })
  test('points on each half', () => {
    const bottomRight = pointAt(700, 700)
    const topRight = pointAt(700, 60)
    expect(bottomRight).toBeGreaterThanOrEqual(1)
    expect(bottomRight).toBeLessThanOrEqual(6)
    expect(topRight).toBeGreaterThanOrEqual(19)
    expect(topRight).toBeLessThanOrEqual(24)
  })
})

describe('daily goal streak', () => {
  const p = (days: Record<string, number>) => ({ days }) as unknown as Progress
  const now = new Date(2026, 11, 18, 20, 0).getTime()
  const d = (back: number) => dayKey(new Date(2026, 11, 18 - back, 12))
  test('counts days in a row that hit the goal', () => {
    expect(dayStreak(p({ [d(0)]: 3, [d(1)]: 4, [d(2)]: 3, [d(4)]: 9 }), 3, now)).toBe(3)
  })
  test("today not done yet keeps yesterday's streak", () => {
    expect(dayStreak(p({ [d(0)]: 1, [d(1)]: 3, [d(2)]: 3 }), 3, now)).toBe(2)
  })
  test('a missed day ends it', () => {
    expect(dayStreak(p({ [d(2)]: 3 }), 3, now)).toBe(0)
  })
})

describe('daily reminder', () => {
  const now = new Date(2026, 11, 18, 18, 0)
  test('a week of reminders, starting today if the time is still to come', () => {
    const r = plan(19 * 60, 3, 0, now)
    expect(r).toHaveLength(7)
    expect(r[0].getDate()).toBe(18)
    expect(r[0].getHours()).toBe(19)
  })
  test("no reminder today once the goal's done", () => {
    expect(plan(19 * 60, 3, 3, now)[0].getDate()).toBe(19)
  })
  test('time already gone today', () => {
    expect(plan(9 * 60, 3, 0, now)).toHaveLength(6)
  })
  test('off', () => {
    expect(plan(null, 3, 0, now)).toEqual([])
  })
})

describe('reopen where you left off', () => {
  const saved = (h: string, at: number) => JSON.stringify({ h, at })
  const now = 1_000_000_000
  test('goes back to a friend game', () => {
    expect(resumeTarget('', saved('#/friend/abc', now - 60_000), now)).toBe('#/friend/abc')
  })
  test("doesn't override a link that was opened", () => {
    expect(resumeTarget('#/puzzles', saved('#/friend/abc', now), now)).toBeNull()
  })
  test('old or one-off pages are skipped', () => {
    expect(resumeTarget('', saved('#/friend/abc', now - 13 * 3600_000), now)).toBeNull()
    expect(resumeTarget('', saved('#/join/XYZ', now), now)).toBeNull()
    expect(resumeTarget('#/', 'garbage', now)).toBeNull()
  })
})

describe('appearance', () => {
  test('match my phone follows the system', async () => {
    const { resolveAppearance } = await import('./settings/appearance')
    expect(resolveAppearance('system', true)).toBe('dark')
    expect(resolveAppearance('system', false)).toBe('light')
    expect(resolveAppearance('light', true)).toBe('light')
  })
})
