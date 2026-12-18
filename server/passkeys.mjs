// Passkeys (WebAuthn) with nothing but node:crypto.
//
// The browser hands over the new key as SPKI DER (AuthenticatorAttestationResponse
// .getPublicKey()) along with the authenticator data, so the server never has to
// decode CBOR. We ask for no attestation ("none"): we only need to know the key
// belongs to whoever is signed in when they add it, not which make of device it is.
//
// Sign-in checks the usual things: the challenge is one we handed out and haven't
// used, the origin and type in clientDataJSON, the relying party hash and the
// user-present flag in the authenticator data, the signature over
// authData || sha256(clientDataJSON), and that the signature counter went up.

import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto'

const CHALLENGE_MS = 5 * 60_000
const challenges = new Map() // challenge (base64url) -> { kind, userId, expires }

export const b64url = (buf) => Buffer.from(buf).toString('base64url')
const fromB64url = (s) => Buffer.from(String(s ?? ''), 'base64url')

/** A one-time challenge for adding a passkey (userId set) or signing in (no user). */
export function newChallenge(kind, userId = null) {
  const now = Date.now()
  for (const [k, v] of challenges) if (v.expires < now) challenges.delete(k)
  const c = b64url(randomBytes(32))
  challenges.set(c, { kind, userId, expires: now + CHALLENGE_MS })
  return c
}

function takeChallenge(c, kind) {
  const v = challenges.get(c)
  challenges.delete(c)
  if (!v || v.kind !== kind || v.expires < Date.now()) return null
  return v
}

/** Where the page was served from, and the relying party id (its host name). */
export function originOf(req, secure) {
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost').split(',')[0].trim()
  const proto = secure ? 'https' : 'http'
  return { origin: `${proto}://${host}`, rpId: host.replace(/:\d+$/, '') }
}

class PasskeyError extends Error {}

function checkClientData(clientDataJSON, type, kind, origin) {
  let cd
  try {
    cd = JSON.parse(fromB64url(clientDataJSON).toString('utf8'))
  } catch {
    throw new PasskeyError('That passkey reply was garbled.')
  }
  if (cd.type !== type) throw new PasskeyError('That passkey reply was the wrong kind.')
  if (cd.origin !== origin) throw new PasskeyError('That passkey was made for a different site.')
  const ch = takeChallenge(cd.challenge, kind)
  if (!ch) throw new PasskeyError('That took too long. Try again.')
  return ch
}

/** Flags and counter from authenticator data, after checking it's for this site. */
function readAuthData(authData, rpId) {
  if (authData.length < 37) throw new PasskeyError('That passkey reply was too short.')
  const rpHash = createHash('sha256').update(rpId).digest()
  if (!authData.subarray(0, 32).equals(rpHash)) throw new PasskeyError('That passkey was made for a different site.')
  const flags = authData[32]
  if (!(flags & 0x01)) throw new PasskeyError('The passkey needs you to confirm it on your device.')
  return { flags, signCount: authData.readUInt32BE(33) }
}

const ALGS = new Set([-7, -8, -257]) // ES256, Ed25519, RS256

/**
 * Check a new passkey from navigator.credentials.create().
 * body: { id, clientDataJSON, authenticatorData, publicKey, alg, name? } (base64url)
 * Returns { userId, id, publicKey (DER Buffer), alg, signCount }.
 */
export function finishRegistration(body, { origin, rpId }) {
  const ch = checkClientData(body.clientDataJSON, 'webauthn.create', 'register', origin)
  const authData = fromB64url(body.authenticatorData)
  const { signCount } = readAuthData(authData, rpId)
  const alg = Number(body.alg)
  if (!ALGS.has(alg)) throw new PasskeyError("This device's passkey type isn't supported.")
  const der = fromB64url(body.publicKey)
  try {
    createPublicKey({ key: der, format: 'der', type: 'spki' })
  } catch {
    throw new PasskeyError("Couldn't read that passkey.")
  }
  const id = String(body.id ?? '')
  if (!/^[A-Za-z0-9_-]{16,1400}$/.test(id)) throw new PasskeyError("Couldn't read that passkey.")
  return { userId: ch.userId, id, publicKey: der, alg, signCount }
}

/**
 * Check a sign-in from navigator.credentials.get().
 * body: { id, clientDataJSON, authenticatorData, signature }
 * stored: the passkey row ({ public_key, alg, sign_count }).
 * Returns the new signature counter.
 */
export function finishSignIn(body, stored, { origin, rpId }) {
  checkClientData(body.clientDataJSON, 'webauthn.get', 'login', origin)
  const authData = fromB64url(body.authenticatorData)
  const { signCount } = readAuthData(authData, rpId)
  const signed = Buffer.concat([authData, createHash('sha256').update(fromB64url(body.clientDataJSON)).digest()])
  const key = createPublicKey({ key: Buffer.from(stored.public_key), format: 'der', type: 'spki' })
  const hash = stored.alg === -8 ? null : 'sha256'
  if (!verify(hash, signed, key, fromB64url(body.signature))) throw new PasskeyError("That passkey didn't check out.")
  // Synced passkeys always report 0; a device that counts must keep counting up.
  if ((signCount !== 0 || stored.sign_count !== 0) && signCount <= stored.sign_count) {
    throw new PasskeyError('That passkey looks copied. Remove it and add it again.')
  }
  return signCount
}

export const isPasskeyError = (e) => e instanceof PasskeyError
