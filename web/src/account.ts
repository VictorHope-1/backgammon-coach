// Accounts on the hosted app (server/server.mjs). Without that server (running
// locally with `npm run dev`), the app works as before with no sign-in.
import { apiFetch, isNativeApp, setAppToken } from './platform'

const LAST_USER = 'bg-coach-last-user'

export type AuthState = { mode: 'local' } | { mode: 'signedOut'; invite: boolean } | { mode: 'signedIn'; username: string; admin?: boolean }

async function json<T>(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T }> {
  const r = await apiFetch(path, init)
  const type = r.headers.get('content-type') ?? ''
  const data = (type.includes('application/json') ? await r.json() : {}) as T
  return { ok: r.ok, status: r.status, data }
}

/** Who was signed in last time on this device, if anyone. */
export const lastUser = (): string | null => {
  try {
    return localStorage.getItem(LAST_USER)
  } catch {
    return null
  }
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
  const r = await json<{ username?: string; error?: string; token?: string }>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!r.ok || !r.data.username) throw new Error(r.data.error ?? `Something went wrong (${r.status}).`)
  if (r.data.token) setAppToken(r.data.token)
  return r.data.username
}

export const signIn = (username: string, password: string) => post('/api/login', { username, password })
/** `gameCode`: a friend's game invite, which lets you sign up without the invite code. */
export const signUp = (username: string, password: string, invite: string, gameCode?: string) =>
  post('/api/signup', { username, password, invite, gameCode })
export async function signOut() {
  localStorage.removeItem(LAST_USER)
  await apiFetch('/api/logout', { method: 'POST' })
  setAppToken(null)
}

// ---------- your account page ----------

export interface PasskeyInfo {
  id: string
  name: string
  created: number
  lastUsed: number | null
}
export interface AccountInfo {
  username: string
  joined: number
  secret: 'pin' | 'password'
  passkeys: PasskeyInfo[]
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await json<T & { error?: string }>(path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (!r.ok) throw new Error(r.data.error ?? `Something went wrong (${r.status}).`)
  return r.data
}

export const getAccount = () => call<AccountInfo>('GET', '/api/account')
export const changeSecret = (current: string, next: string) =>
  call<{ secret: 'pin' | 'password' }>('POST', '/api/account/secret', { current, next })
export async function deleteAccount(confirm: string) {
  await call('DELETE', '/api/account', { confirm })
  localStorage.removeItem(LAST_USER)
  setAppToken(null)
  // the copies of their games and progress kept on this device too (keys end ":<username>")
  const mine = (k: string) => k.toLowerCase().endsWith(`:${confirm.toLowerCase()}`)
  for (const k of Object.keys(localStorage)) if (mine(k)) localStorage.removeItem(k)
}
export const removePasskey = (id: string) => call<{ passkeys: PasskeyInfo[] }>('DELETE', `/api/passkey/${encodeURIComponent(id)}`)

/** A 4-digit PIN, or a password of 10 or more characters (the server's rule too). */
export const secretOk = (s: string) => /^[0-9]{4}$/.test(s) || (s.length >= 10 && s.length <= 200)

// ---------- passkeys ----------

const toB64 = (b: ArrayBuffer) => {
  let s = ''
  for (const x of new Uint8Array(b)) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromB64 = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

// Not in the phone apps: their pages come from the phone, not our site, and a
// passkey belongs to a site.
export const passkeysAvailable = () =>
  !isNativeApp() &&
  typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials && window.isSecureContext

/** Why a passkey prompt failed, in words, or null if the player just closed it. */
function passkeyError(e: unknown): Error | null {
  const name = (e as { name?: string })?.name
  if (name === 'NotAllowedError' || name === 'AbortError') return null
  if (name === 'InvalidStateError') return new Error("This device already has a passkey for your account.")
  return e instanceof Error ? e : new Error(String(e))
}

/** A guess at a name for the new passkey, so the list tells them apart. */
function deviceName() {
  const ua = navigator.userAgent
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua)) return 'iPad'
  if (/Android/.test(ua)) return 'Android phone'
  if (/Mac OS X/.test(ua)) return 'Mac'
  if (/Windows/.test(ua)) return 'Windows PC'
  if (/Linux/.test(ua)) return 'Linux PC'
  return 'Passkey'
}

/** Make a passkey on this device for the signed-in account. Null if cancelled. */
export async function addPasskey(): Promise<PasskeyInfo[] | null> {
  const o = await call<{ challenge: string; rpId: string; userId: string; username: string; exclude: string[] }>(
    'POST',
    '/api/passkey/register-options',
    {},
  )
  let cred: PublicKeyCredential
  try {
    cred = (await navigator.credentials.create({
      publicKey: {
        challenge: fromB64(o.challenge),
        rp: { id: o.rpId, name: 'Gammonly' },
        user: { id: fromB64(o.userId), name: o.username, displayName: o.username },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -8 },
          { type: 'public-key', alg: -257 },
        ],
        excludeCredentials: o.exclude.map((id) => ({ type: 'public-key' as const, id: fromB64(id) })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
        attestation: 'none',
        timeout: 120_000,
      },
    })) as PublicKeyCredential
  } catch (e) {
    const err = passkeyError(e)
    if (err) throw err
    return null
  }
  const r = cred.response as AuthenticatorAttestationResponse
  const publicKey = r.getPublicKey?.()
  if (!publicKey) throw new Error("This browser can't add passkeys here. Try an up-to-date Chrome, Safari or Edge.")
  const res = await call<{ passkeys: PasskeyInfo[] }>('POST', '/api/passkey/register', {
    id: cred.id,
    clientDataJSON: toB64(r.clientDataJSON),
    authenticatorData: toB64(r.getAuthenticatorData()),
    publicKey: toB64(publicKey),
    alg: r.getPublicKeyAlgorithm(),
    name: deviceName(),
  })
  return res.passkeys
}

/** Sign in with a passkey saved on this device (or a phone nearby). Null if cancelled. */
export async function signInWithPasskey(): Promise<string | null> {
  const o = await call<{ challenge: string; rpId: string }>('POST', '/api/passkey/login-options', {})
  let cred: PublicKeyCredential
  try {
    cred = (await navigator.credentials.get({
      publicKey: { challenge: fromB64(o.challenge), rpId: o.rpId, userVerification: 'preferred', timeout: 120_000 },
    })) as PublicKeyCredential
  } catch (e) {
    const err = passkeyError(e)
    if (err) throw err
    return null
  }
  const r = cred.response as AuthenticatorAssertionResponse
  const res = await call<{ username: string; token?: string }>('POST', '/api/passkey/login', {
    id: cred.id,
    clientDataJSON: toB64(r.clientDataJSON),
    authenticatorData: toB64(r.authenticatorData),
    signature: toB64(r.signature),
  })
  if (res.token) setAppToken(res.token)
  return res.username
}
