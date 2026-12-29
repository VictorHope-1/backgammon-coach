// Player settings kept on this device: how the board looks and how games feel.
import { useEffect, useState } from 'react'

export type BoardTheme = 'classic' | 'navy' | 'walnut' | 'slate' | 'contrast'
export type GameSpeed = 'slow' | 'normal' | 'fast'

export type Appearance = 'dark' | 'light' | 'system'

export interface Settings {
  /** Dark or light screens, or whatever the phone or computer is set to. */
  appearance: Appearance
  theme: BoardTheme
  /** Home board and bear-off tray on the left. */
  leftHanded: boolean
  speed: GameSpeed
  /** Play the move as soon as the last die is used, with a moment to undo. */
  autoConfirm: boolean
  /** Play moves for you when there's only one possible. */
  autoForced: boolean
  /** A short buzz on hits, dice and your turn (phones). */
  vibrate: boolean
  /** Against Monty: warn before you play a mistake. */
  tutor: boolean
  /** Keep the screen on during a game. */
  keepAwake: boolean
  /** Puzzles a day to keep your day streak going. */
  dailyGoal: number
  /** Daily puzzle reminder (phone app), as minutes after midnight; null when off. */
  reminderAt: number | null
}

const KEY = 'bg-coach-settings'
export const DEFAULTS: Settings = {
  appearance: 'dark',
  theme: 'classic',
  leftHanded: false,
  speed: 'normal',
  autoConfirm: false,
  autoForced: true,
  vibrate: true,
  tutor: false,
  keepAwake: true,
  dailyGoal: 3,
  reminderAt: null,
}

function read(): Settings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) } : { ...DEFAULTS }
  } catch {
    return { ...DEFAULTS }
  }
}

let current = read()
const listeners = new Set<(s: Settings) => void>()

export const getSettings = () => current

export function setSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    // private mode: keep it for this visit
  }
  for (const l of listeners) l(current)
}

/** Called with the new settings after every change. */
export function subscribeSettings(fn: (s: Settings) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function useSettings(): Settings {
  const [s, set] = useState(current)
  useEffect(() => {
    listeners.add(set)
    set(current)
    return () => {
      listeners.delete(set)
    }
  }, [])
  return s
}

/** How long things take at each game speed, as a multiple of normal. */
export const speedFactor = (s: GameSpeed) => (s === 'slow' ? 1.8 : s === 'fast' ? 0.4 : 1)
