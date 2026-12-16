// Accounts on the hosted app (server/server.mjs). Without that server (running
// locally with `npm run dev`), the app works as before with no sign-in.

const LAST_USER = 'bg-coach-last-user'

export type AuthState = { mode: 'local' } | { mode: 'signedOut'; invite: boolean } | { mode: 'signedIn'; username: string; admin?: boolean }

async function json<T>(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T }> {
  const r = await fetch(path, { credentials: 'same-origin', ...init })
  const type = r.headers.get('content-type') ?? ''
  const data = (type.includes('application/json') ? await r.json() : {}) as T
  return { ok: r.ok, status: r.status, data }
}

/** Is there an account server, and who is signed in? */
export async function checkAuth(): Promise<AuthState> {
  try {
    const cfg = await json<{ accounts?: boolean; invite?: boolean }>('/api/config')
    if (!cfg.ok || !cfg.data.accounts) return { mode: 'local' }
    const me = await json<{ username?: string; admin?: boolean }>('/api/me')
    if (me.ok && me.data.username) {
      localStorage.setItem(LAST_USER, me.data.username)
      return { mode: 'signedIn', username: me.data.username, admin: !!me.data.admin }
    }
    localStorage.removeItem(LAST_USER)
    return { mode: 'signedOut', invite: !!cfg.data.invite }
  } catch {
    // Offline (the installed app with no signal): carry on as the last signed-in
    // player, so their puzzles and history still work; it syncs when back online.
    const last = localStorage.getItem(LAST_USER)
    return last ? { mode: 'signedIn', username: last } : { mode: 'local' }
  }
}

async function post(path: string, body: unknown): Promise<string> {
  const r = await json<{ username?: string; error?: string }>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!r.ok || !r.data.username) throw new Error(r.data.error ?? `Something went wrong (${r.status}).`)
  return r.data.username
}

export const signIn = (username: string, password: string) => post('/api/login', { username, password })
/** `gameCode`: a friend's game invite, which lets you sign up without the invite code. */
export const signUp = (username: string, password: string, invite: string, gameCode?: string) =>
  post('/api/signup', { username, password, invite, gameCode })
export async function signOut() {
  localStorage.removeItem(LAST_USER)
  await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' })
}
