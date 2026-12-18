// The coaching report: which kinds of position cost you most, from every game you've
// had reviewed and every puzzle you've tried. Pure functions, so they're easy to test.
import type { HistoryGame } from '../history'
import { checkerThemes } from '../game/themes'
import type { Puzzle } from '../puzzles/library'
import { THEMES } from '../puzzles/library'
import type { Progress } from '../puzzles/progress'

export interface Area {
  /** A puzzle theme, or 'doubling' / 'taking'. */
  key: string
  name: string
  decisions: number
  /** Total equity lost. */
  loss: number
  /** Mistakes and blunders. */
  errors: number
}

export interface Tendencies {
  /** Cube decisions where you should have doubled and rolled instead. */
  missedDoubles: number
  /** You doubled when you shouldn't have. */
  wrongDoubles: number
  /** You took when you should have passed. */
  badTakes: number
  /** You passed when you should have taken. */
  badPasses: number
  cubeDecisions: number
  responses: number
}

export interface WeakSpot {
  key: string
  title: string
  detail: string
  /** Puzzle theme to practise. */
  theme: string
}

export interface Report {
  games: number
  decisions: number
  /** Your overall performance rating (average equity lost per decision x 500). */
  pr: number
  areas: Area[]
  tendencies: Tendencies
  weakSpots: WeakSpot[]
  strengths: Area[]
  puzzleThemes: { theme: string; tried: number; solved: number }[]
}

const pr = (a: { decisions: number; loss: number }) => (a.decisions ? (500 * a.loss) / a.decisions : 0)
export const areaPr = pr

const AREA_NAMES: Record<string, string> = { doubling: 'Doubling', taking: 'Taking and passing' }
const areaName = (k: string) => AREA_NAMES[k] ?? THEMES[k]?.name ?? k
/** Areas with fewer decisions than this aren't judged; it's too early to tell. */
const MIN_DECISIONS = 6

export function buildReport(history: HistoryGame[], progress?: Progress, library?: Puzzle[]): Report {
  const areas = new Map<string, Area>()
  const add = (key: string, loss: number, error: boolean) => {
    const a = areas.get(key) ?? { key, name: areaName(key), decisions: 0, loss: 0, errors: 0 }
    a.decisions++
    a.loss += loss
    if (error) a.errors++
    areas.set(key, a)
  }
  const t: Tendencies = { missedDoubles: 0, wrongDoubles: 0, badTakes: 0, badPasses: 0, cubeDecisions: 0, responses: 0 }
  let games = 0
  let decisions = 0
  let loss = 0
  for (const h of history) {
    if (!h.review) continue
    games++
    let moveNo = 0
    for (const d of h.review.decisions) {
      if (d.player !== 0) continue
      if (d.kind === 'move') moveNo++
      if (d.label === 'forced') continue
      decisions++
      loss += d.loss
      const error = d.label === 'mistake' || d.label === 'blunder'
      const wrong = d.label !== 'best' && d.label !== 'good'
      if (d.kind === 'move') {
        for (const th of checkerThemes(d, moveNo)) add(th, d.loss, error)
      } else if (d.kind === 'cube') {
        t.cubeDecisions++
        add('doubling', d.loss, error)
        if (wrong && d.played.startsWith('No')) t.missedDoubles++
        if (wrong && !d.played.startsWith('No')) t.wrongDoubles++
      } else {
        t.responses++
        add('taking', d.loss, error)
        if (wrong && d.played === 'Take') t.badTakes++
        if (wrong && d.played === 'Pass') t.badPasses++
      }
    }
  }
  const overall = pr({ decisions, loss })
  const list = [...areas.values()].sort((a, b) => pr(b) - pr(a))
  const judged = list.filter((a) => a.decisions >= MIN_DECISIONS)

  const weakSpots: WeakSpot[] = []
  for (const a of judged) {
    if (weakSpots.length >= 3) break
    const p = pr(a)
    if (p < Math.max(6, overall * 1.15)) continue
    weakSpots.push(spotFor(a, t, overall))
  }

  const strengths = judged
    .filter((a) => pr(a) < overall * 0.7)
    .sort((a, b) => pr(a) - pr(b))
    .slice(0, 3)

  const puzzleThemes: Report['puzzleThemes'] = []
  if (progress && library) {
    const byId = new Map(library.map((p) => [p.id, p]))
    const counts = new Map<string, { tried: number; solved: number }>()
    for (const a of Object.values(progress.first)) {
      const p = byId.get(a.id)
      if (!p) continue
      for (const th of p.themes) {
        const c = counts.get(th) ?? { tried: 0, solved: 0 }
        c.tried++
        if (a.ok) c.solved++
        counts.set(th, c)
      }
    }
    for (const [theme, c] of counts) puzzleThemes.push({ theme, ...c })
    puzzleThemes.sort((a, b) => a.solved / a.tried - b.solved / b.tried)
  }

  return { games, decisions, pr: overall, areas: list, tendencies: t, weakSpots, strengths, puzzleThemes }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function spotFor(a: Area, t: Tendencies, overall: number): WeakSpot {
  const p = pr(a)
  const vs = overall > 0 ? ` That's ${(p / overall).toFixed(1)} times what you lose on an average decision.` : ''
  if (a.key === 'doubling') {
    const early = t.wrongDoubles > t.missedDoubles
    return {
      key: a.key,
      title: early ? 'You double too soon' : 'You hang on to the cube too long',
      detail: `Of your ${plural(t.cubeDecisions, 'cube decision')}, ${plural(t.missedDoubles, 'double')} ${t.missedDoubles === 1 ? 'was' : 'were'} missed and ${plural(t.wrongDoubles, 'double')} came too early.${vs}`,
      theme: early ? 'nodouble' : 'double',
    }
  }
  if (a.key === 'taking') {
    const takes = t.badTakes > t.badPasses
    return {
      key: a.key,
      title: takes ? 'You take doubles you should pass' : 'You pass doubles you could take',
      detail: `Of the ${plural(t.responses, 'double')} you've faced, you took ${t.badTakes} you should have passed and passed ${t.badPasses} you should have taken.${vs}`,
      theme: takes ? 'pass' : 'take',
    }
  }
  return {
    key: a.key,
    title: `${a.name} positions cost you most`,
    detail: `In ${plural(a.decisions, 'position')} like this you made ${plural(a.errors, 'mistake or blunder', 'mistakes or blunders')}, with an error rating of ${p.toFixed(1)}.${vs}`,
    theme: a.key,
  }
}
