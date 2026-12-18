// The offline engine (wildbg in WebAssembly) and the board conversion around it.
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { initialPosition, legalPlays, positionKey, type Position } from '../game/rules'
import { fromPips, moveText, toCubeEval, toEngineMoves, toPips, type WildbgMove } from './convert'
import init, { starting_position, Wildbg } from './wildbg/wildbg_wasm.js'

let w: Wildbg
beforeAll(async () => {
  await init({ module_or_path: readFileSync(new URL('./wildbg/wildbg_wasm_bg.wasm', import.meta.url)) })
  w = new Wildbg()
})

const board = (pos: Position, p: 0 | 1): [number[], number[]] => [pos[1 - p], pos[p]]

describe('offline engine', () => {
  test('the starting position matches wildbg, both ways round', () => {
    const start = initialPosition()
    expect(toPips(board(start, 0))).toEqual(Array.from(starting_position()))
    expect(fromPips(toPips(board(start, 1)))).toEqual(board(start, 1))
  })

  test('opening 3-1 makes the 5-point, and every answer is a legal play', () => {
    const start = initialPosition()
    const pips = toPips(board(start, 0))
    const a = w.analyze(Int8Array.from(pips), 3, 1, false) as { moves: WildbgMove[] }
    const moves = toEngineMoves(pips, a.moves, false)
    expect(moves[0].move).toBe('8/5 6/5')
    expect(moves[0].eqdiff).toBe(0)
    expect(moves[0].offline).toBe(true)
    const legal = new Set(legalPlays(start, 0, [3, 1]).map((p) => positionKey(p.position)))
    expect(moves.length).toBe(legal.size)
    for (const m of moves) {
      const pos: Position = [m.board[1], m.board[0]]
      expect(legal.has(positionKey(pos))).toBe(true)
    }
  })

  test('hits are marked', () => {
    // a blot of theirs on my 5-point (their 20-point)
    const pips = new Array(26).fill(0)
    pips[8] = 2
    pips[5] = -1
    pips[24] = -14
    expect(moveText(pips, [{ from: 8, to: 5 }, { from: 8, to: 5 }])).toBe('8/5* 8/5')
  })

  test('cube advice in a big racing lead says double and pass', () => {
    const pips = new Array(26).fill(0)
    pips[1] = 3 // me: three checkers left on the ace point
    pips[24] = -15 // them: everything back
    const c = toCubeEval(w.cube_info(Int8Array.from(pips)), w.evaluate(Int8Array.from(pips)).probabilities)
    expect(c.offline).toBe(true)
    expect(c.text).toMatch(/pass/)
  })
})
