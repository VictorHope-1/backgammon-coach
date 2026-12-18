// Runs wildbg (compiled to WebAssembly, see ./wildbg/README.md) off the main thread.
import init, { Wildbg } from './wildbg/wildbg_wasm.js'
import wasmUrl from './wildbg/wildbg_wasm_bg.wasm?url'

export type Request =
  | { id: number; op: 'moves'; pips: number[]; dice: [number, number]; onePointer: boolean }
  | { id: number; op: 'cube'; pips: number[] }
  | { id: number; op: 'ping' }

let engine: Promise<Wildbg> | null = null
const ready = () => (engine ??= init({ module_or_path: wasmUrl }).then(() => new Wildbg()))

self.onmessage = async (e: MessageEvent<Request>) => {
  const r = e.data
  try {
    const w = await ready()
    let result: unknown = null
    if (r.op === 'moves') result = w.analyze(Int8Array.from(r.pips), r.dice[0], r.dice[1], r.onePointer)
    else if (r.op === 'cube') result = { cube: w.cube_info(Int8Array.from(r.pips)), eval: w.evaluate(Int8Array.from(r.pips)) }
    self.postMessage({ id: r.id, result })
  } catch (err) {
    self.postMessage({ id: r.id, error: String((err as Error)?.message ?? err) })
  }
}
