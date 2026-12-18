// Learning-path progress: which lessons are done, and whether the player has
// chosen to learn or skip (so the welcome only shows once per account). Saved in
// the browser and, when signed in, on the server.
import { apiFetch } from '../platform'
import { useSyncExternalStore } from 'react'

export interface LearnProgress {
  /** Set once the player picks Learn or Skip on the welcome screen. */
  decided: boolean
  /** Lesson id -> time it was finished. */
  done: Record<string, number>
  updatedAt: number
}

const BASE_KEY = 'bg-coach-learn'
let account: string | null = null
const key = () => (account ? `${BASE_KEY}:${account}` : BASE_KEY)
const fresh = (): LearnProgress => ({ decided: false, done: {}, updatedAt: 0 })

let state: LearnProgress = read()
const listeners = new Set<() => void>()

function read(): LearnProgress {
  try {
    const s = localStorage.getItem(key())
    return s ? { ...fresh(), ...(JSON.parse(s) as LearnProgress) } : fresh()
  } catch {
    return fresh()
  }
}

function write(p: LearnProgress, push = true) {
  state = p
  try {
    localStorage.setItem(key(), JSON.stringify(p))
  } catch {
    // ignore: kept in memory
  }
  listeners.forEach((l) => l())
  if (push && account) {
    apiFetch('/api/learn', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(p),
    }).catch(() => {})
  }
}

/** Switch to the signed-in player's progress, merging with the server's copy. */
export async function setLearnAccount(username: string | null) {
  account = username
  write(read(), false)
  if (!account) return
  try {
    const r = await apiFetch('/api/learn')
    if (!r.ok) return
    const server = (await r.json()) as LearnProgress | null
    if (server && server.updatedAt > state.updatedAt) write({ ...fresh(), ...server }, false)
    else if (state.updatedAt > 0) write(state)
  } catch {
    // offline: local copy
  }
}

export function getLearn(): LearnProgress {
  return state
}

export function useLearn(): LearnProgress {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

export function decide() {
  if (!state.decided) write({ ...state, decided: true, updatedAt: Date.now() })
}

export function completeLesson(id: string) {
  write({ ...state, decided: true, done: { ...state.done, [id]: Date.now() }, updatedAt: Date.now() })
}

export function resetLearn() {
  write({ decided: true, done: {}, updatedAt: Date.now() })
}

/** Asks the play screen to start a practice game (read once by App). */
export const PRACTICE_FLAG = 'bg-coach-start-practice'
