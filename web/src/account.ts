// Accounts on the hosted app (server/server.mjs). Without that server (running
// locally with `npm run dev`), the app works as before with no sign-in.

export type AuthState = { mode: 'local' } | { mode: 'signedOut'; invite: boolean } | { mode: 'signedIn'; username: string }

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
    const me = await json<{ username?: string }>('/api/me')
    if (me.ok && me.data.username) return { mode: 'signedIn', username: me.data.username }
    return { mode: 'signedOut', invite: !!cfg.data.invite }
  } catch {
    return { mode: 'local' }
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
export const signUp = (username: string, password: string, invite: string) => post('/api/signup', { username, password, invite })
export async function signOut() {
  await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' })
}
