import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import * as online from '../../web/src/game/online.ts'
import { playOut, signUp, startServer } from './helpers.mjs'

let srv
before(async () => (srv = await startServer()))
after(() => srv.stop())

test('rematch seats both players in a new game, once', async () => {
  const ann = await signUp(srv.base, 'ann')
  const bob = await signUp(srv.base, 'bob')
  const g = (await ann.post('/api/friends/games', { length: 1 })).data
  assert.equal((await bob.post('/api/friends/join', { code: g.code })).status, 200)
  assert.equal((await ann.post(`/api/friends/games/${g.id}/rematch`)).status, 409, 'not before the match ends')
  await playOut([ann, bob], g.id, online)
  const r1 = await bob.post(`/api/friends/games/${g.id}/rematch`)
  const r2 = await ann.post(`/api/friends/games/${g.id}/rematch`)
  assert.equal(r1.status, 200)
  assert.equal(r1.data.id, r2.data.id)
  const v = (await ann.get(`/api/friends/games/${r1.data.id}`)).data
  assert.deepEqual(v.players, ['bob', 'ann'])
  assert.equal(v.seat, 1)
  assert.equal((await ann.get(`/api/friends/games/${g.id}`)).data.rematchId, r1.data.id)
})

test('tells the other player when it is their move, and a friend joining', async () => {
  const cat = await signUp(srv.base, 'cat')
  const dan = await signUp(srv.base, 'dan')
  const g = (await cat.post('/api/friends/games', { length: 1 })).data
  await dan.post('/api/friends/join', { code: g.code })
  assert.ok((await cat.get('/api/push/test-log')).data.some((m) => m.title === 'dan joined your game'))
  await playOut([cat, dan], g.id, online)
  const both = [...(await cat.get('/api/push/test-log')).data, ...(await dan.get('/api/push/test-log')).data]
  assert.ok(both.some((m) => /^Your move against/.test(m.title)))
  assert.ok(both.some((m) => / won the match$/.test(m.title)))
  assert.ok(both.every((m) => m.url === `/#/friend/${g.id}` || m.title.endsWith('joined your game')))
})

test('push subscriptions are checked', async () => {
  const eve = await signUp(srv.base, 'eve')
  assert.equal((await eve.post('/api/push/subscribe', { subscription: { endpoint: 'http://evil/', keys: { p256dh: 'x', auth: 'y' } } })).status, 400)
  assert.equal((await eve.post('/api/push/subscribe', { subscription: { endpoint: 'https://push.example/abc', keys: { p256dh: 'x', auth: 'y' } } })).status, 200)
  assert.equal(Buffer.from((await eve.get('/api/push/key')).data.publicKey, 'base64url').length, 65)
})
