// Web Push with no npm packages: phone and desktop notifications for friend games
// ("your move", a friend joined, a chat message). Uses Node's crypto only.
//
// - Messages are encrypted for each browser with RFC 8291 (aes128gcm, RFC 8188).
// - The server identifies itself to the push services with VAPID (RFC 8292). Its key
//   pair is made on first start and kept in DATA_DIR/vapid.json, so subscriptions keep
//   working across restarts and deploys (the volume persists).
import { createCipheriv, createECDH, createPrivateKey, createPublicKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const b64u = (buf) => Buffer.from(buf).toString('base64url')
const fromB64u = (s) => Buffer.from(s, 'base64url')

/** Load or make the server's VAPID key pair. */
export function loadVapid(dataDir) {
  const file = join(dataDir, 'vapid.json')
  if (existsSync(file)) {
    const { privateJwk } = JSON.parse(readFileSync(file, 'utf8'))
    return vapidFrom(privateJwk)
  }
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const privateJwk = privateKey.export({ format: 'jwk' })
  writeFileSync(file, JSON.stringify({ privateJwk }), { mode: 0o600 })
  return vapidFrom(privateJwk)
}

function vapidFrom(privateJwk) {
  const privateKey = createPrivateKey({ key: privateJwk, format: 'jwk' })
  const pubJwk = createPublicKey(privateKey).export({ format: 'jwk' })
  // the raw uncompressed point (0x04 || x || y) is what browsers want as applicationServerKey
  const publicKey = b64u(Buffer.concat([Buffer.from([4]), fromB64u(pubJwk.x), fromB64u(pubJwk.y)]))
  return { privateKey, publicKey }
}

/** The VAPID Authorization header for a push service origin. */
export function vapidHeader(vapid, endpoint, subject) {
  const aud = new URL(endpoint).origin
  const header = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  const claims = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }))
  const data = `${header}.${claims}`
  const sig = sign('sha256', Buffer.from(data), { key: vapid.privateKey, dsaEncoding: 'ieee-p1363' })
  return `vapid t=${data}.${b64u(sig)}, k=${vapid.publicKey}`
}

/**
 * Encrypt `payload` for one subscription (RFC 8291). `salt` and `serverKeys` are only
 * passed in by tests; normally they're fresh for every message.
 */
export function encrypt(payload, keys, salt = randomBytes(16), serverKeys = null) {
  const uaPublic = fromB64u(keys.p256dh)
  const authSecret = fromB64u(keys.auth)
  const ecdh = createECDH('prime256v1')
  if (serverKeys) ecdh.setPrivateKey(serverKeys)
  else ecdh.generateKeys()
  const asPublic = ecdh.getPublicKey()
  const shared = ecdh.computeSecret(uaPublic)
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic])
  const ikm = Buffer.from(hkdfSync('sha256', shared, authSecret, keyInfo, 32))
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16))
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12))
  const cipher = createCipheriv('aes-128-gcm', cek, nonce)
  // one record: the message, then the 0x02 "last record" delimiter
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()])
  const rs = Buffer.alloc(4)
  rs.writeUInt32BE(4096)
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, body])
}

/**
 * Send one notification. Resolves to 'ok', 'gone' (the subscription has expired and
 * should be forgotten) or 'failed'.
 */
export async function sendPush(vapid, subject, sub, message) {
  try {
    const r = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: vapidHeader(vapid, sub.endpoint, subject),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(24 * 3600),
        Urgency: 'high',
        // a newer message with the same topic replaces one still waiting on the push service
        ...(message.tag ? { Topic: message.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) } : {}),
      },
      body: encrypt(JSON.stringify(message), sub.keys),
      signal: AbortSignal.timeout(10_000),
    })
    if (r.status === 404 || r.status === 410) return 'gone'
    return r.ok ? 'ok' : 'failed'
  } catch {
    return 'failed'
  }
}
