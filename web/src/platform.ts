// Website or phone app?
//
// The website talks to its own server with a cookie. The phone apps (Capacitor, see
// web/capacitor.config.ts) load the app from the phone itself, so every request goes
// to the hosted server by full address, and the session travels as a token header.

const TOKEN_KEY = 'bg-coach-app-token'

interface CapacitorGlobal {
  isNativePlatform?: () => boolean
  getPlatform?: () => string
}

export const isNativeApp = (): boolean => {
  const cap = (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor
  return !!cap?.isNativePlatform?.()
}

/** 'ios', 'android' or 'web'. */
export const platform = (): string => (isNativeApp() ? ((globalThis as { Capacitor?: CapacitorGlobal }).Capacitor?.getPlatform?.() ?? 'web') : 'web')

/** The hosted server the phone apps use. */
export const APP_SERVER = (import.meta.env.VITE_APP_SERVER as string | undefined) ?? 'https://frosty-grove-201.fly.dev'

const base = () => (isNativeApp() ? APP_SERVER : '')

export function appToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}
export function setAppToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

/** fetch() for the app's own server: /api/... and /engine/... */
export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (!isNativeApp()) return fetch(path, { credentials: 'same-origin', ...init })
  const headers = new Headers(init.headers)
  headers.set('X-Gammonly-App', '1')
  const t = appToken()
  if (t) headers.set('Authorization', `Bearer ${t}`)
  return fetch(base() + path, { ...init, headers, credentials: 'omit' })
}

/** A full URL for EventSource, which can't send headers. */
export function apiUrl(path: string): string {
  if (!isNativeApp()) return path
  const t = appToken()
  return base() + path + (t ? `${path.includes('?') ? '&' : '?'}session=${encodeURIComponent(t)}` : '')
}

/** A link to a page of the website (invite links, the privacy notice). */
export const siteUrl = (path: string) => (isNativeApp() ? APP_SERVER + path : new URL(path, location.origin).href)
