// Daily puzzle reminder in the phone app. Notifications are set on the phone itself
// (Capacitor local notifications) for the next week, so they arrive even with no
// signal. Once today's goal is done, today's reminder is taken off.
import { isNativeApp } from '../platform'
import { doneToday, getProgress } from '../puzzles/progress'
import { getSettings } from './store'

const FIRST_ID = 7001
const DAYS = 7

type LN = typeof import('@capacitor/local-notifications').LocalNotifications
let plugin: Promise<LN> | null = null
const ln = () => (plugin ??= import('@capacitor/local-notifications').then((m) => m.LocalNotifications))

/** Ask for permission to show notifications. Returns false if the player said no. */
export async function allowReminders(): Promise<boolean> {
  if (!isNativeApp()) return false
  const n = await ln()
  const p = await n.checkPermissions()
  if (p.display === 'granted') return true
  return (await n.requestPermissions()).display === 'granted'
}

const LINES = [
  "Your daily puzzles are waiting.",
  "A few puzzles before bed?",
  "Keep your streak going with a quick puzzle.",
  "Monty's set you some puzzles.",
]

/** Work out the reminders for the coming week. Exported for tests. */
export function plan(at: number | null, goal: number, done: number, now = new Date()): Date[] {
  if (at === null) return []
  const out: Date[] = []
  for (let i = 0; i < DAYS; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, Math.floor(at / 60), at % 60)
    if (d.getTime() <= now.getTime()) continue
    if (i === 0 && done >= goal) continue
    out.push(d)
  }
  return out
}

let last = ''
/** Bring the phone's scheduled reminders in line with the settings and today's puzzles. */
export async function syncReminders(): Promise<void> {
  if (!isNativeApp()) return
  const { reminderAt, dailyGoal } = getSettings()
  const when = plan(reminderAt, dailyGoal, doneToday(getProgress()))
  const sig = when.map((d) => d.getTime()).join(',')
  if (sig === last) return
  last = sig
  try {
    const n = await ln()
    await n.cancel({ notifications: Array.from({ length: DAYS + 1 }, (_, i) => ({ id: FIRST_ID + i })) })
    if (when.length === 0) return
    if ((await n.checkPermissions()).display !== 'granted') return
    await n.schedule({
      notifications: when.map((at, i) => ({
        id: FIRST_ID + i,
        title: 'Gammonly',
        body: LINES[at.getDate() % LINES.length],
        schedule: { at },
        extra: { url: '#/puzzles' },
      })),
    })
  } catch {
    last = ''
  }
}

/** Open the puzzles when a reminder is tapped. Call once at start-up. */
export function listenForReminderTaps() {
  if (!isNativeApp()) return
  ln()
    .then((n) =>
      n.addListener('localNotificationActionPerformed', (e) => {
        const url = (e.notification.extra as { url?: string } | undefined)?.url
        if (url) location.hash = url
      }),
    )
    .catch(() => {})
}
