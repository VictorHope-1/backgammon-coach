// Turn reminders: phone and desktop notifications when it's your move in a friend
// game and the app isn't open. The server sends them (server/push.mjs); this file
// asks the browser for permission and registers the device with the server.
import { apiFetch, isNativeApp } from './platform'
import { useEffect, useState } from 'react'

export type ReminderState = 'unsupported' | 'install' | 'blocked' | 'off' | 'on' | 'busy'

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
const supported = () => !isNativeApp() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  return (await navigator.serviceWorker.getRegistration()) ?? null
}

export async function reminderState(): Promise<ReminderState> {
  if (!supported()) return isIos() && !isNativeApp() ? 'install' : 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  const reg = await registration()
  if (!reg) return 'unsupported'
  return (await reg.pushManager.getSubscription()) ? 'on' : 'off'
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64url.replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(s.length))
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

export async function turnOnReminders(): Promise<ReminderState> {
  if (!supported()) return isIos() && !isNativeApp() ? 'install' : 'unsupported'
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return perm === 'denied' ? 'blocked' : 'off'
  const reg = await navigator.serviceWorker.ready
  const { publicKey } = await (await apiFetch('/api/push/key')).json()
  let sub = await reg.pushManager.getSubscription()
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
  const r = await apiFetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: sub.toJSON() }),
  })
  if (!r.ok) throw new Error("Couldn't turn reminders on. Try again in a minute.")
  return 'on'
}

export async function turnOffReminders(): Promise<ReminderState> {
  const reg = await registration()
  const sub = await reg?.pushManager.getSubscription()
  if (sub) {
    await apiFetch('/api/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => {})
    await sub.unsubscribe()
  }
  return 'off'
}

export function useReminders(): [ReminderState, () => void, string | null] {
  const [state, setState] = useState<ReminderState>('busy')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    reminderState().then(setState).catch(() => setState('unsupported'))
  }, [])
  const toggle = () => {
    const was = state
    setState('busy')
    setError(null)
    ;(was === 'on' ? turnOffReminders() : turnOnReminders())
      .then(setState)
      .catch((e) => {
        setError((e as Error).message)
        setState(was)
      })
  }
  return [state, toggle, error]
}
