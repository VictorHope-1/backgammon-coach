// Trainer data (tools/trainers/generate.py): opening plays and replies, and race
// cube decisions, in the puzzle library's format. Loaded the first time a trainer opens.
import { decode, loadLibrary, type CubePuzzle, type MovePuzzle, type RawPuzzle } from '../puzzles/library'

export interface OpeningItem extends MovePuzzle {
  /** For a reply: the opening move the other side played, e.g. "8/5 6/5". */
  after?: string
  /** For a reply: the opening roll, e.g. [3, 1]. */
  openingRoll?: [number, number]
}

async function load(name: string): Promise<(RawPuzzle & { after?: string })[]> {
  const r = await fetch(`/trainers/${name}.json`)
  if (!r.ok) throw new Error(`Couldn't load the trainer (${r.status}).`)
  return ((await r.json()) as { items: (RawPuzzle & { after?: string })[] }).items
}

let openings: Promise<OpeningItem[]> | null = null
export function loadOpenings(): Promise<OpeningItem[]> {
  openings ??= load('openings')
    .then((items) =>
      items.map((raw) => {
        const p = decode(raw) as OpeningItem
        const m = /^o(\d)(\d)-/.exec(raw.id)
        if (m && raw.after) {
          p.after = raw.after
          p.openingRoll = [Number(m[1]), Number(m[2])]
        }
        return p
      }),
    )
    .catch((e) => {
      openings = null
      throw e
    })
  return openings
}

let race: Promise<CubePuzzle[]> | null = null
export function loadRace(): Promise<CubePuzzle[]> {
  race ??= load('race')
    .then((items) => items.map((raw) => decode(raw) as CubePuzzle))
    .catch((e) => {
      race = null
      throw e
    })
  return race
}

/** Positions for pip counting: real ones from the puzzle library. */
export const loadPipPositions = () => loadLibrary().then((all) => all.map((p) => p.position))

/** n random items, no repeats. */
export function pick<T>(list: T[], n: number, rnd = Math.random): T[] {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a.slice(0, n)
}

/** How a checker play is graded in the trainers: equity lost against the best. */
export function grade(loss: number | null): 'best' | 'fine' | 'wrong' {
  if (loss === null) return 'wrong'
  if (loss < 0.005) return 'best'
  return loss < 0.03 ? 'fine' : 'wrong'
}

// best scores, kept on this device
const BEST_KEY = 'bg-coach-trainer-best'
export type TrainerId = 'openings' | 'replies' | 'pips' | 'race'
export function bestScores(): Partial<Record<TrainerId, number>> {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}')
  } catch {
    return {}
  }
}
export function saveScore(id: TrainerId, score: number): boolean {
  const b = bestScores()
  if (b[id] !== undefined && b[id]! >= score) return false
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify({ ...b, [id]: score }))
  } catch {
    // ignore
  }
  return true
}
