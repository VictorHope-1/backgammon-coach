import { describe, expect, it } from 'vitest'
import { LEVELS, levelInfo, pickNoisy } from './levels'

describe('bot levels', () => {
  it('old matches without a level play at full strength', () => {
    expect(levelInfo(undefined).id).toBe('expert')
    expect(levelInfo(undefined).noise).toBe(0)
  })

  it('expert always picks the best move', () => {
    for (let i = 0; i < 100; i++) expect(pickNoisy([0.3, 0.29, -0.5], 0)).toBe(0)
  })

  it('weaker levels pick the best move less often', () => {
    const scores = [0.1, 0.08, 0.05, 0.0, -0.1]
    const bestRate = (sd: number) => {
      let n = 0
      for (let i = 0; i < 4000; i++) if (pickNoisy(scores, sd) === 0) n++
      return n / 4000
    }
    const rates = LEVELS.map((l) => bestRate(l.noise))
    for (let i = 1; i < rates.length; i++) expect(rates[i]).toBeGreaterThan(rates[i - 1])
    expect(rates[rates.length - 1]).toBe(1)
  })
})
