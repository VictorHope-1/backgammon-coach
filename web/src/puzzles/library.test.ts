// Checks the generated puzzle library against the app's own rules: every stored
// answer must be a legal play the board will accept, and cube puzzles must agree
// with gnubg's equities.
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { legalPlays, positionKey } from '../game/rules'
import type { Puzzle } from './library'

const raw = readFileSync(new URL('../../public/puzzles/library.json', import.meta.url), 'utf8')
vi.stubGlobal('fetch', async () => new Response(raw))
const { loadLibrary } = await import('./library')
const all: Puzzle[] = await loadLibrary()

describe('puzzle library', () => {
  it('has puzzles with unique ids', () => {
    expect(all.length).toBeGreaterThan(100)
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length)
  })

  it('every checker puzzle answer is a legal play, and the best is clearly best', () => {
    for (const p of all) {
      if (p.kind !== 'move') continue
      expect(p.position[0].reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(15)
      const legal = new Set(legalPlays(p.position, 0, p.dice).map((x) => positionKey(x.position)))
      for (const m of p.moves) expect(legal.has(positionKey(m.position)), `${p.id} ${m.text}`).toBe(true)
      // each listed move is a different position (the notation was read correctly)
      expect(new Set(p.moves.map((m) => positionKey(m.position))).size, p.id).toBe(p.moves.length)
      expect(p.moves[1].loss).toBeGreaterThanOrEqual(0.039)
    }
    // Checks all ~13k checker puzzles: a few seconds in CI, 15+ s on slower laptops.
  }, 120_000)

  it('cube answers follow the equities', () => {
    for (const p of all) {
      if (p.kind === 'move') continue
      const { noDouble, doubleTake, doublePass } = p.eval
      if (p.kind === 'cube') expect(p.answer === 'double', p.id).toBe(Math.min(doubleTake, doublePass) > noDouble)
      else expect(p.answer === 'take', p.id).toBe(doubleTake < doublePass)
    }
  })

  it('has a rating and at least one known theme for each puzzle', () => {
    for (const p of all) {
      expect(p.rating).toBeGreaterThanOrEqual(600)
      expect(p.rating).toBeLessThanOrEqual(2400)
      expect(p.themes.length).toBeGreaterThan(0)
    }
  })
})
