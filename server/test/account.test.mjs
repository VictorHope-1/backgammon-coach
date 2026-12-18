// Accounts: passwords instead of PINs, passkeys, data export and deleting an account.
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { after, before, test } from 'node:test'
import { client, signUp, startServer } from './helpers.mjs'

let srv
before(async () => (srv = await startServer()))
after(() => srv.stop())

const b64 = (b) => Buffer.from(b).toString('base64url')

/** A pretend authenticator: an ES256 key and a signature counter. */
function authenticator(base) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const id = b64(randomBytes(32))
  const origin = base
  const rpHash = createHash('sha256').update(new URL(base).hostname).digest()
  let counter = 0
  const authData = (flags = 0x05) => {
    const a = Buffer.alloc(37)
    rpHash.copy(a, 0)
    a[32] = flags
    a.writeUInt32BE(counter, 33)
    return a
  }
  const clientData = (type, challenge, o = origin) => Buffer.from(JSON.stringify({ type, challenge, origin: o }))
  return {
    id,
    create(challenge) {
      return {
        id,
        clientDataJSON: b64(clientData('webauthn.create', challenge)),
        authenticatorData: b64(authData()),
        publicKey: b64(publicKey.export({ format: 'der', type: 'spki' })),
        alg: -7,
        name: 'Test phone',
      }
    },
    get(challenge, { o, tamper } = {}) {
      counter++
      const ad = authData()
      const cd = clientData('webauthn.get', challenge, o)
      const sig = sign('sha256', Buffer.concat([ad, createHash('sha256').update(cd).digest()]), privateKey)
      if (tamper) sig[sig.length - 1] ^= 1
      return { id, clientDataJSON: b64(cd), authenticatorData: b64(ad), signature: b64(sig) }
    },
    rewind() {
      counter = 0
    },
  }
}

test('sign up with a password, and switch between PIN and password', async () => {
  const short = await client(srv.base).post('/api/signup', { username: 'shorty', password: 'abc12', invite: 'letmein' })
  assert.equal(short.status, 400)
  const a = client(srv.base)
  assert.equal((await a.post('/api/signup', { username: 'pat', password: 'correct horse', invite: 'letmein' })).status, 200)
  assert.equal((await a.get('/api/account')).data.secret, 'password')

  const other = client(srv.base)
  assert.equal((await other.post('/api/login', { username: 'pat', password: 'correct horse' })).status, 200)

  // wrong current secret is refused
  assert.equal((await a.post('/api/account/secret', { current: 'nope', next: '4321' })).status, 403)
  const r = await a.post('/api/account/secret', { current: 'correct horse', next: '4321' })
  assert.equal(r.status, 200)
  assert.equal(r.data.secret, 'pin')
  // the other device was signed out
  assert.equal((await other.get('/api/me')).status, 401)
  assert.equal((await client(srv.base).post('/api/login', { username: 'pat', password: '4321' })).status, 200)
})

test('add a passkey, sign in with it, and remove it', async () => {
  const a = await signUp(srv.base, 'kim')
  const dev = authenticator(srv.base)
  const opts = (await a.post('/api/passkey/register-options')).data
  assert.ok(opts.challenge && opts.userId)
  assert.equal(opts.rpId, '127.0.0.1')
  const reg = await a.post('/api/passkey/register', dev.create(opts.challenge))
  assert.equal(reg.status, 200, JSON.stringify(reg.data))
  assert.equal(reg.data.passkeys.length, 1)
  assert.equal(reg.data.passkeys[0].name, 'Test phone')

  // a challenge can't be used twice
  assert.equal((await a.post('/api/passkey/register', dev.create(opts.challenge))).status, 400)

  // sign in on a new device
  const b = client(srv.base)
  let ch = (await b.post('/api/passkey/login-options')).data.challenge
  const ok = await b.post('/api/passkey/login', dev.get(ch))
  assert.equal(ok.status, 200, JSON.stringify(ok.data))
  assert.equal(ok.data.username, 'kim')
  assert.equal((await b.get('/api/me')).data.username, 'kim')

  // a bad signature, the wrong site, or a counter going backwards are refused
  const c = client(srv.base)
  ch = (await c.post('/api/passkey/login-options')).data.challenge
  assert.equal((await c.post('/api/passkey/login', dev.get(ch, { tamper: true }))).status, 401)
  ch = (await c.post('/api/passkey/login-options')).data.challenge
  assert.equal((await c.post('/api/passkey/login', dev.get(ch, { o: 'https://evil.example' }))).status, 401)
  dev.rewind()
  ch = (await c.post('/api/passkey/login-options')).data.challenge
  assert.equal((await c.post('/api/passkey/login', dev.get(ch))).status, 401)
  assert.equal((await c.get('/api/me')).status, 401)

  // remove it; then it doesn't work any more
  const del = await a.del(`/api/passkey/${dev.id}`)
  assert.equal(del.data.passkeys.length, 0)
  ch = (await c.post('/api/passkey/login-options')).data.challenge
  assert.equal((await c.post('/api/passkey/login', dev.get(ch))).status, 401)
})

test('export your data, then delete the account', async () => {
  const a = await signUp(srv.base, 'lee')
  const b = await signUp(srv.base, 'max')
  await a.post('/api/friends/people', { username: 'max' })
  const game = (await a.post('/api/friends/games', { length: 1 })).data
  await b.post('/api/friends/join', { code: game.code })

  const ex = await a.get('/api/account/export')
  assert.equal(ex.status, 200)
  assert.equal(ex.data.account.username, 'lee')
  assert.equal(ex.data.friendGames.length, 1)
  assert.equal(ex.data.friends[0].friend, 'max')

  assert.equal((await a.del('/api/account', { confirm: 'wrong' })).status, 400)
  assert.equal((await a.del('/api/account', { confirm: 'LEE' })).status, 200)
  assert.equal((await a.get('/api/me')).status, 401)
  assert.equal((await client(srv.base).post('/api/login', { username: 'lee', password: '1234' })).status, 401)
  // the game against them has gone from max's list, and the name is free again
  const games = (await b.get('/api/friends/games')).data
  assert.equal((games.games ?? games).length, 0)
  assert.equal((await client(srv.base).post('/api/signup', { username: 'lee', password: '1234', invite: 'letmein' })).status, 200)
})

test('the phone apps sign in with a token instead of a cookie', async () => {
  const pre = await fetch(`${srv.base}/api/login`, {
    method: 'OPTIONS',
    headers: { Origin: 'capacitor://localhost', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-gammonly-app' },
  })
  assert.equal(pre.status, 204)
  assert.equal(pre.headers.get('access-control-allow-origin'), 'capacitor://localhost')
  assert.match(pre.headers.get('access-control-allow-headers'), /Authorization/)
  // other sites get no CORS headers
  const evil = await fetch(`${srv.base}/api/config`, { headers: { Origin: 'https://evil.example' } })
  assert.equal(evil.headers.get('access-control-allow-origin'), null)

  await signUp(srv.base, 'appy')
  const r = await fetch(`${srv.base}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Gammonly-App': '1', Origin: 'https://localhost' },
    body: JSON.stringify({ username: 'appy', password: '1234' }),
  })
  const { token } = await r.json()
  assert.ok(token)
  const me = await fetch(`${srv.base}/api/me`, { headers: { Authorization: `Bearer ${token}` } })
  assert.equal((await me.json()).username, 'appy')
  // the website doesn't get the token in the reply
  const web = await client(srv.base).post('/api/login', { username: 'appy', password: '1234' })
  assert.equal(web.data.token, undefined)
  // the token in the URL only works for live updates
  assert.equal((await fetch(`${srv.base}/api/me?session=${token}`)).status, 401)
})
