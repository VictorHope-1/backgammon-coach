import { describe, expect, it } from 'vitest'
import { applyStep, initialPosition, type Position } from './game/rules'
import { personaInfo, styleFeature, styleScore } from './personas'

describe("Monty's characters", () => {
  // player 1 to move; a player-0 blot sits on its 8-point = player 1's 17-point
  const before: Position = initialPosition()
  before[0][7] = 2 // keep 8-point as is
  before[0][12] = 4
  before[0][9] = 1 // my blot on 10 (their 15-point)
  before[1][12] = 4
  before[1][16] = 1 // one of theirs on their 17-point
  const hitting = applyStep(before, 1, 17, 15).pos
  const quiet = applyStep(before, 1, 8, 6).pos

  it('counts hits and blots for the mover', () => {
    expect(styleFeature('hits', before, hitting, 1)).toBe(1)
    expect(styleFeature('hits', before, quiet, 1)).toBe(0)
    expect(styleFeature('blots', before, hitting, 1)).toBeGreaterThan(styleFeature('blots', before, quiet, 1))
  })

  it('Rex likes the hit and Cara the quiet move', () => {
    const rex = personaInfo('rex')!
    const cara = personaInfo('cara')!
    expect(styleScore(rex, before, hitting, 1)).toBeGreaterThan(styleScore(rex, before, quiet, 1))
    expect(styleScore(cara, before, quiet, 1)).toBeGreaterThan(styleScore(cara, before, hitting, 1))
  })
})
