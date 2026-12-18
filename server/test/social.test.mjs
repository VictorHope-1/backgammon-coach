import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import * as online from '../../web/src/game/online.ts'
import { playOut, signUp, startServer } from './helpers.mjs'

let srv
before(async () => (srv = await startServer({ TEST_CLOCK_MS: '1500' })))
after(() => srv.stop())

test('challenge a friend, who can turn it down', async () => {
  const ann = await signUp(srv.base, 'ann')
  const bob = await signUp(srv.base, 'bob')
  assert.equal((await ann.post('/api/friends/challenge', { username: 'nobody', length: 3 })).status, 404)
  const { id } = (await ann.post('/api/friends/challenge', { username: 'BOB', length: 3, clock: 'none', rated: true })).data
  const list = (await bob.get('/api/friends/games')).data
  assert.ok(list.find((g) => g.id === id && g.challenge && g.opponent === 'ann'))
  assert.ok((await bob.get('/api/push/test-log')).data.some((m) => m.title === 'ann challenged you'))
  assert.equal((await bob.del(`/api/friends/games/${id}`)).status, 200)
  assert.ok((await ann.get('/api/push/test-log')).data.some((m) => /turned down/.test(m.title)))
  // challenging makes you friends
  assert.deepEqual((await bob.get('/api/friends/people')).data.map((f) => f.username), ['ann'])
})

test('chat goes to both players and is checked', async () => {
  const cat = await signUp(srv.base, 'cat')
  const dan = await signUp(srv.base, 'dan')
  const { id } = (await cat.post('/api/friends/challenge', { username: 'dan', length: 1 })).data
  assert.equal((await cat.post(`/api/friends/games/${id}/chat`, { text: 'x'.repeat(201) })).status, 400)
  const v = (await cat.post(`/api/friends/games/${id}/chat`, { text: '  good   luck ' })).data
  assert.deepEqual(v.chat.map((c) => [c.seat, c.text]), [[0, 'good luck']])
  const seen = (await dan.get(`/api/friends/games/${id}`)).data
  assert.equal(seen.chat[0].text, 'good luck')
  assert.ok((await dan.get('/api/push/test-log')).data.some((m) => m.title === 'cat' && m.body === 'good luck'))
})

test('a rated match moves both ratings and the head-to-head record', async () => {
  const eve = await signUp(srv.base, 'eve')
  const fay = await signUp(srv.base, 'fay')
  const { id } = (await eve.post('/api/friends/challenge', { username: 'fay', length: 1, rated: true })).data
  const end = await playOut([eve, fay], id, online)
  const v = (await eve.get(`/api/friends/games/${id}`)).data
  const winner = end.match.winner
  assert.ok(v.ratingChange[winner] > 0 && v.ratingChange[1 - winner] < 0)
  const ladder = (await eve.get('/api/ladder')).data
  assert.equal(ladder.players.length, 2)
  assert.ok(ladder.players[0].rating > 1500)
  const people = (await eve.get('/api/friends/people')).data
  assert.equal(people[0].wins + people[0].losses, 1)
})

test('running out of time loses the match', async () => {
  const gus = await signUp(srv.base, 'gus')
  const hal = await signUp(srv.base, 'hal')
  const { id } = (await gus.post('/api/friends/challenge', { username: 'hal', length: 3, clock: 'blitz', rated: true })).data
  let v = (await gus.get(`/api/friends/games/${id}`)).data
  await gus.post(`/api/friends/games/${id}/actions`, { version: v.version, action: { type: 'start' } })
  v = (await gus.get(`/api/friends/games/${id}`)).data
  assert.equal(v.clock.running, v.match.game.turn)
  await new Promise((r) => setTimeout(r, 4000)) // the server's timer catches it
  v = (await gus.get(`/api/friends/games/${id}`)).data
  assert.equal(v.match.game.phase, 'matchOver')
  assert.equal(v.match.timedOut, v.clock.reserve[0] === 0 ? 0 : 1)
  assert.ok(v.ratingChange)
})

test('two players looking for the same match get paired', async () => {
  const ivy = await signUp(srv.base, 'ivy')
  const jon = await signUp(srv.base, 'jon')
  assert.deepEqual((await ivy.post('/api/ladder/seek', { length: 5, clock: 'standard' })).data, { waiting: true })
  assert.equal((await jon.get('/api/ladder')).data.seeks.filter((s) => s.username === 'ivy').length, 1)
  const paired = (await jon.post('/api/ladder/seek', { length: 5, clock: 'standard' })).data
  assert.ok(paired.gameId)
  assert.equal((await ivy.get('/api/ladder/seek')).data.gameId, paired.gameId)
  const v = (await ivy.get(`/api/friends/games/${paired.gameId}`)).data
  assert.equal(v.rated, true)
  assert.equal(v.clock.control, 'standard')
})
