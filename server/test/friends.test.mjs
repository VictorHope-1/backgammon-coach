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
