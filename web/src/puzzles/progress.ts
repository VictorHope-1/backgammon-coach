// Puzzle progress: your puzzle rating (Elo-style, like chess.com), streaks and every
// attempt. Kept in localStorage; when signed in to the hosted app it is also saved
// on the server (/api/puzzles), so it follows you between your phone and laptop.
import { apiFetch } from '../platform'
import { useSyncExternalStore } from 'react'
import type { Puzzle } from './library'

export interface Attempt {
  id: string
  ok: boolean
  at: number
  /** Rating change; 0 for practice (unrated) attempts. */
  delta: number
  /** The answer you gave, e.g. "13/7 8/7" or "Take". */
  answer?: string
}

export interface Progress {
  rating: number
  rated: number // number of rated attempts
  streak: number
  bestStreak: number
  /** First attempt at each puzzle, by id. Later tries are practice and don't change this. */
  first: Record<string, Attempt>
  /** Most recent attempts, newest first. */
  recent: Attempt[]
  updatedAt: number
  /** Your own mistakes replayed as puzzles (puzzles/mine.ts), by puzzle id. */
  mine?: Record<string, MineAttempt>
  /** Rating after each rated attempt: [time, rating], oldest first (the last 500). */
  ratingLog?: [number, number][]
  /** Puzzles done on each day (local date, YYYY-MM-DD), for the daily goal and day streak. */
  days?: Record<string, number>
}

export interface MineAttempt {
  /** Found Monty's answer at least once. */
  solved: boolean
  tries: number
  at: number
}

const START_RATING = 1200
const BASE_KEY = 'bg-coach-puzzles'
let account: string | null = null
const key = () => (account ? `${BASE_KEY}:${account}` : BASE_KEY)

const fresh = (): Progress => ({ rating: START_RATING, rated: 0, streak: 0, bestStreak: 0, first: {}, recent: [], updatedAt: 0 })

let state: Progress = read()
const listeners = new Set<() => void>()

function read(): Progress {
  try {
    const s = localStorage.getItem(key())
    return s ? withDays({ ...fresh(), ...(JSON.parse(s) as Progress) }) : fresh()
  } catch {
    return fresh()
  }
}

function write(p: Progress, push = true) {
  state = p
  try {
    localStorage.setItem(key(), JSON.stringify(p))
  } catch {
    // storage full or blocked: keep going in memory
  }
  listeners.forEach((l) => l())
  if (push) schedulePush()
}

let pushTimer: ReturnType<typeof setTimeout> | null = null
function schedulePush() {
  if (!account) return
  if (pushTimer) clearTimeout(pushTimer)
  pushTimer = setTimeout(() => {
    apiFetch('/api/puzzles', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    }).catch(() => {}) // sent again with the next attempt
  }, 800)
}

/** Switch to the signed-in player's progress (null = this browser only). */
export async function setPuzzleAccount(username: string | null) {
  account = username
  write(read(), false)
  if (!account) return
  try {
    const r = await apiFetch('/api/puzzles')
    if (!r.ok) return
    const server = (await r.json()) as Progress | null
    // keep whichever copy has seen more recent activity
    if (server && server.updatedAt > state.updatedAt) write(withDays({ ...fresh(), ...server }), false)
    else if (state.updatedAt > 0) schedulePush()
  } catch {
    // offline: the local copy is used and pushed later
  }
}

export function getProgress(): Progress {
  return state
}

export function useProgress(): Progress {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

/** Chance of solving a puzzle of rating `r` at player rating `you` (Elo). */
export function expected(you: number, r: number): number {
  return 1 / (1 + 10 ** ((r - you) / 400))
}

/** Record an attempt. Rated attempts move your rating; returns the change. */
export function recordAttempt(p: Puzzle, ok: boolean, rated: boolean, answer?: string): number {
  const s = state
  const firstTime = !s.first[p.id]
  const isRated = rated && firstTime
  let delta = 0
  if (isRated) {
    const k = s.rated < 20 ? 40 : s.rated < 60 ? 28 : 20
    delta = Math.round(k * ((ok ? 1 : 0) - expected(s.rating, p.rating)))
    if (ok && delta < 1) delta = 1
    if (!ok && delta > -1) delta = -1
  }
  const at = Date.now()
  const attempt: Attempt = { id: p.id, ok, at, delta, answer }
  const streak = isRated ? (ok ? s.streak + 1 : 0) : s.streak
  write({
    ...s,
    rating: s.rating + delta,
    rated: s.rated + (isRated ? 1 : 0),
    streak,
    bestStreak: Math.max(s.bestStreak, streak),
    first: firstTime ? { ...s.first, [p.id]: attempt } : s.first,
    recent: [attempt, ...s.recent].slice(0, 100),
    updatedAt: at,
    ratingLog: isRated ? [...ratingHistory(s), [at, s.rating + delta] as [number, number]].slice(-500) : s.ratingLog,
    days: countDay(s, at),
  })
  return delta
}

/**
 * Your puzzle rating over time. Older progress didn't keep a log, so the start of it is
 * worked out backwards from your recent attempts.
 */
export function ratingHistory(p: Progress = state): [number, number][] {
  if (p.ratingLog?.length) return p.ratingLog
  const out: [number, number][] = []
  let r = p.rating
  for (const a of p.recent) {
    if (!a.delta) continue
    out.push([a.at, r])
    r -= a.delta
  }
  return out.reverse()
}

/** Record a try at one of your own mistakes. Not rated. */
export function recordMistake(id: string, ok: boolean) {
  const s = state
  const was = s.mine?.[id]
  const at = Date.now()
  write({ ...s, mine: { ...s.mine, [id]: { solved: !!was?.solved || ok, tries: (was?.tries ?? 0) + 1, at } }, updatedAt: at, days: countDay(s, at) })
}

// ---------- daily goal and day streak ----------

/** Local date as YYYY-MM-DD. */
export function dayKey(t: number | Date = Date.now()): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function countDay(s: Progress, at: number): Record<string, number> {
  const days = { ...s.days }
  const k = dayKey(at)
  days[k] = (days[k] ?? 0) + 1
  // keep about a year
  const keys = Object.keys(days).sort()
  for (const old of keys.slice(0, Math.max(0, keys.length - 400))) delete days[old]
  return days
}

/** Progress saved before days were counted: work them out from the attempts we have. */
function withDays(p: Progress): Progress {
  if (p.days) return p
  const days: Record<string, number> = {}
  const seen = new Set<string>()
  for (const a of [...Object.values(p.first), ...p.recent]) {
    const id = `${a.id}@${a.at}`
    if (seen.has(id)) continue
    seen.add(id)
    const k = dayKey(a.at)
    days[k] = (days[k] ?? 0) + 1
  }
  return { ...p, days }
}

/** Puzzles done today. */
export const doneToday = (p: Progress = state) => p.days?.[dayKey()] ?? 0

/**
 * Days in a row you've hit the goal. Today counts once you hit it; until then the
 * streak still stands from yesterday.
 */
export function dayStreak(p: Progress, goal: number, now = Date.now()): number {
  const days = p.days ?? {}
  const d = new Date(now)
  let n = 0
  if ((days[dayKey(d)] ?? 0) >= goal) n++
  for (;;) {
    d.setDate(d.getDate() - 1)
    if ((days[dayKey(d)] ?? 0) >= goal) n++
    else break
  }
  return n
}

export function resetProgress() {
  write({ ...fresh(), updatedAt: Date.now() })
}

/**
 * The next rated puzzle: one you haven't tried, close to your rating, from the
 * chosen theme ('all', 'move', 'cube' or a theme name). Slightly randomised.
 */
export function pickNext(all: Puzzle[], filter: string, exclude?: string): Puzzle | undefined {
  const s = state
  const pool = all.filter((p) => !s.first[p.id] && p.id !== exclude && matchesFilter(p, filter))
  if (pool.length === 0) return undefined
  // aim a little above your rating, chess.com-style, with some spread
  const target = s.rating + 50 + (Math.random() - 0.5) * 300
  let best: Puzzle | undefined
  let bestD = Infinity
  for (let i = 0; i < 200; i++) {
    const p = pool[Math.floor(Math.random() * pool.length)]
    const d = Math.abs(p.rating - target)
    if (d < bestD) {
      best = p
      bestD = d
    }
  }
  return best
}

export function matchesFilter(p: Puzzle, filter: string): boolean {
  if (filter === 'all') return true
  if (filter === 'move') return p.kind === 'move'
  if (filter === 'cube') return p.kind !== 'move'
  return p.themes.includes(filter)
}
