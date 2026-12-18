// Client for the gnubg engine service (engine/server.py), proxied at /engine.
import { useEffect, useState } from 'react'
import type { Cube, Dice, MatchState } from './game/match'
import { offlineCube, offlineMoves, offlineSupported, warmUp } from './offline/offline'
import { apiFetch } from './platform'
import { other, type Player, type Position, type Side } from './game/rules'

export interface EngineMove {
  move: string
  equity: number
  eqdiff: number
  probs: number[] | null
  board: [Side, Side] // [opponent, player on roll]
  /** Worked out on the device by the offline engine, not by Monty. */
  offline?: boolean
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
  offline?: boolean
}

const DEFAULT_BASE = '/engine'
const BASE = (import.meta.env.VITE_ENGINE_URL as string | undefined) ?? DEFAULT_BASE

export function context(pos: Position, cube: Cube, score: [number, number], length: number, crawford: boolean, p: Player) {
  return {
    board: [pos[other(p)], pos[p]],
    cube: { value: cube.value, owner: cube.owner === -1 ? 'centre' : cube.owner === p ? 'me' : 'opponent' },
    match: { length, score: [score[p], score[other(p)]], crawford },
  }
}

// Which engine answered last: Monty on the server, or the offline engine on the
// device (wildbg, src/offline) when the server can't be reached.
export type EngineSource = 'monty' | 'offline'
let source: EngineSource = 'monty'
const listeners = new Set<(s: EngineSource) => void>()
function setSource(s: EngineSource) {
  if (s === source) return
  source = s
  for (const l of listeners) l(s)
}
export const engineSource = () => source
export function useEngineSource(): EngineSource {
  const [s, set] = useState(source)
  useEffect(() => {
    listeners.add(set)
    return () => {
      listeners.delete(set)
    }
  }, [])
  return s
}

class NoServer extends Error {}
// After Monty fails to answer, use the offline engine for a minute before trying
// the server again, rather than waiting on a dead connection for every move.
const RETRY_MS = 60_000
let skipServerUntil = 0

async function serverPost<T>(path: string, body: unknown): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new NoServer('offline')
  if (Date.now() < skipServerUntil) throw new NoServer('waiting to retry')
  let r: Response
  try {
    const init: RequestInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    }
    r = BASE === DEFAULT_BASE ? await apiFetch(`${BASE}${path}`, init) : await fetch(`${BASE}${path}`, init)
  } catch {
    throw new NoServer('unreachable')
  }
  if (r.status === 502 || r.status === 503 || r.status === 504) throw new NoServer(`engine ${r.status}`)
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(data.error ?? `engine error ${r.status}`)
  return data as T
}

/** Ask Monty; if the server can't be reached, ask the offline engine instead. */
async function ask<T>(path: '/moves' | '/cube', body: EngineContext & { dice?: Dice; plies: number }): Promise<T> {
  try {
    const res = await serverPost<T>(path, body)
    setSource('monty')
    return res
  } catch (e) {
    if (!(e instanceof NoServer) || !offlineSupported()) throw e
    if (Date.now() >= skipServerUntil) skipServerUntil = Date.now() + RETRY_MS
    const res = path === '/moves' ? await offlineMoves(body, body.dice!) : await offlineCube(body)
    setSource('offline')
    return res as T
  }
}

export type EngineContext = ReturnType<typeof context>

/** Legal moves for the player on roll in `ctx`, best first. */
export async function movesFor(ctx: EngineContext, dice: Dice, plies = 2): Promise<EngineMove[]> {
  const res = await ask<{ moves: EngineMove[] } | EngineMove[]>('/moves', { ...ctx, dice, plies })
  return Array.isArray(res) ? res : res.moves
}

/** Cube evaluation with the player on roll in `ctx` as the potential doubler. */
export function cubeFor(ctx: EngineContext, plies = 2): Promise<CubeEval> {
  return ask<CubeEval>('/cube', { ...ctx, plies })
}

/** All legal moves for `p`, best first, from p's point of view. */
export async function rankMoves(m: MatchState, p: Player, dice: Dice, plies = 2): Promise<EngineMove[]> {
  const g = m.game
  return movesFor(context(g.pos, g.cube, m.score, m.length, g.crawford, p), dice, plies)
}

/** Cube evaluation with `p` on roll (p is the potential doubler). */
export async function evaluateCube(m: MatchState, p: Player, plies = 2): Promise<CubeEval> {
  const g = m.game
  return cubeFor(context(g.pos, g.cube, m.score, m.length, g.crawford, p), plies)
}

/** Can games be played and reviewed? True if Monty answers, or if the offline engine can stand in. */
export async function engineHealthy(): Promise<boolean> {
  try {
    const r = BASE === DEFAULT_BASE ? await apiFetch(`${BASE}/health`, { signal: AbortSignal.timeout(10_000) }) : await fetch(`${BASE}/health`)
    if (r.ok) {
      skipServerUntil = 0
      setSource('monty')
      warmUp() // so the offline engine is cached for later
      return true
    }
    if (r.status === 401) return false
  } catch {
    // no signal, or the server is down
  }
  if (!offlineSupported()) return false
  skipServerUntil = Date.now() + RETRY_MS
  setSource('offline')
  return true
}
