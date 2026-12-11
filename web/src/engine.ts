// Client for the gnubg engine service (engine/server.py), proxied at /engine.
import type { Cube, Dice, MatchState } from './game/match'
import { other, type Player, type Position, type Side } from './game/rules'

export interface EngineMove {
  move: string
  equity: number
  eqdiff: number
  probs: number[] | null
  board: [Side, Side] // [opponent, player on roll]
}

export interface CubeEval {
  optimal: number
  noDouble: number
  doubleTake: number
  doubleDrop: number
  recommendation: number
  text: string
  probs: number[]
  cubelessEquity: number
}

const BASE = import.meta.env.VITE_ENGINE_URL ?? '/engine'

export function context(pos: Position, cube: Cube, score: [number, number], length: number, crawford: boolean, p: Player) {
  return {
    board: [pos[other(p)], pos[p]],
    cube: { value: cube.value, owner: cube.owner === -1 ? 'centre' : cube.owner === p ? 'me' : 'opponent' },
    match: { length, score: [score[p], score[other(p)]], crawford },
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await r.json()
  if (!r.ok) throw new Error(data.error ?? `engine error ${r.status}`)
  return data as T
}

export type EngineContext = ReturnType<typeof context>

/** Legal moves for the player on roll in `ctx`, best first. */
export async function movesFor(ctx: EngineContext, dice: Dice, plies = 2): Promise<EngineMove[]> {
  const res = await post<{ moves: EngineMove[] }>('/moves', { ...ctx, dice, plies })
  return res.moves
}

/** Cube evaluation with the player on roll in `ctx` as the potential doubler. */
export function cubeFor(ctx: EngineContext, plies = 2): Promise<CubeEval> {
  return post<CubeEval>('/cube', { ...ctx, plies })
}

/** All legal moves for `p`, best first, from p's point of view. */
export async function rankMoves(m: MatchState, p: Player, dice: Dice, plies = 2): Promise<EngineMove[]> {
  const g = m.game
  const res = await post<{ moves: EngineMove[] }>('/moves', {
    ...context(g.pos, g.cube, m.score, m.length, g.crawford, p),
    dice,
    plies,
  })
  return res.moves
}

/** Cube evaluation with `p` on roll (p is the potential doubler). */
export async function evaluateCube(m: MatchState, p: Player, plies = 2): Promise<CubeEval> {
  const g = m.game
  return post<CubeEval>('/cube', { ...context(g.pos, g.cube, m.score, m.length, g.crawford, p), plies })
}

export async function engineHealthy(): Promise<boolean> {
  try {
    const r = await fetch(`${BASE}/health`)
    return r.ok
  } catch {
    return false
  }
}
