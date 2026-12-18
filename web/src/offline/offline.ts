// The offline engine: wildbg running on the device, for when Monty (gnubg on the
// server) can't be reached. It's a decent player but plays every game as a money
// game, so its match-play and cube advice is rougher. Reviews made with it are
// marked, and checked again by Monty once there's a signal.
import type { CubeEval, EngineContext, EngineMove } from '../engine'
import type { Dice } from '../game/match'
import type { Side } from '../game/rules'
import { toCubeEval, toEngineMoves, toPips, type WildbgCube, type WildbgMove, type WildbgProbs } from './convert'
import type { Request } from './worker'

type Pending = { ok: (v: unknown) => void; fail: (e: Error) => void }
let worker: Worker | null = null
const pending = new Map<number, Pending>()
let nextId = 1

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never

function call<T>(msg: WithoutId<Request>): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const p = pending.get(e.data.id)
      pending.delete(e.data.id)
      if (!p) return
      if (e.data.error) p.fail(new Error(e.data.error))
      else p.ok(e.data.result)
    }
    worker.onerror = (e) => {
      for (const p of pending.values()) p.fail(new Error(e.message || "The offline engine didn't start."))
      pending.clear()
      worker = null
    }
  }
  const id = nextId++
  return new Promise<T>((ok, fail) => {
    pending.set(id, { ok: ok as (v: unknown) => void, fail })
    worker!.postMessage({ ...msg, id })
  })
}

export const offlineSupported = () => typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined'

/** Load the engine now (and so get it cached for later), without waiting. */
export function warmUp() {
  if (offlineSupported()) call({ op: 'ping' }).catch(() => {})
}

/** A 1-point match, or the last game of any match at double match point. */
const onePointer = (ctx: EngineContext) => {
  const { length, score } = ctx.match
  return length > 0 && score[0] === length - 1 && score[1] === length - 1
}

export async function offlineMoves(ctx: EngineContext, dice: Dice): Promise<EngineMove[]> {
  const pips = toPips(ctx.board as [Side, Side])
  const one = onePointer(ctx)
  const a = await call<{ moves: WildbgMove[] }>({ op: 'moves', pips, dice: [dice[0], dice[1]], onePointer: one })
  return toEngineMoves(pips, a.moves, one)
}

export async function offlineCube(ctx: EngineContext): Promise<CubeEval> {
  const pips = toPips(ctx.board as [Side, Side])
  const r = await call<{ cube: WildbgCube; eval: { probabilities: WildbgProbs } }>({ op: 'cube', pips })
  return toCubeEval(r.cube, r.eval.probabilities)
}
