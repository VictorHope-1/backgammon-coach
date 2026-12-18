import assert from 'node:assert/strict'
import { createVerify } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { encrypt, loadVapid, vapidHeader } from '../push.mjs'

// RFC 8291, Appendix A
test('encrypts a push message exactly as the RFC example', () => {
  const body = encrypt(
    Buffer.from('V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24', 'base64url'),
    { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
    Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url'),
    Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url'),
  )
  assert.equal(
    body.toString('base64url'),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
  )
})

test('VAPID keys persist and sign a valid ES256 token', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vapid-'))
  const a = loadVapid(dir)
  const b = loadVapid(dir)
  assert.equal(a.publicKey, b.publicKey)
  assert.equal(Buffer.from(a.publicKey, 'base64url').length, 65)
  const h = vapidHeader(a, 'https://fcm.googleapis.com/fcm/send/abc', 'https://example.test')
  const [, t, k] = /^vapid t=([^,]+), k=(.+)$/.exec(h)
  assert.equal(k, a.publicKey)
  const [hd, cl, sig] = t.split('.')
  assert.equal(JSON.parse(Buffer.from(cl, 'base64url')).aud, 'https://fcm.googleapis.com')
  const v = createVerify('sha256')
  v.update(`${hd}.${cl}`)
  const raw = Buffer.from(a.publicKey, 'base64url')
  const jwk = { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') }
  assert.ok(v.verify({ key: jwk, format: 'jwk', dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')))
})
