import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import * as online from '../../web/src/game/online.ts'
import { playOut, signUp, startServer } from './helpers.mjs'

let srv
before(async () => (srv = await startServer()))
after(() => srv.stop())

const byName = (players, name) => players.find((p) => p.name === name)

test('a knockout plays through to a winner, with a bye', async () => {
  const names = ['tia', 'uma', 'val']
  const ps = []
  for (const n of names) ps.push({ name: n, c: await signUp(srv.base, n) })
  const owner = ps[0].c
  assert.equal((await owner.post('/api/tournaments', { name: 'Xmas', format: 'knockout', length: 1, players: ['uma'] })).status, 400) // too few
  const r = await owner.post('/api/tournaments', { name: 'Xmas cup', format: 'knockout', length: 1, clock: 'none', players: ['uma', 'val'] })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  let t = r.data
  assert.equal(t.rounds, 2)
  assert.equal(t.players.length, 3)
  const real = t.matches.filter((m) => m.gameId)
  assert.equal(real.length, 1)
  assert.equal(t.matches.filter((m) => m.bye).length, 1)
  // both players hear about their match
  const [a, b] = [real[0].a, real[0].b]
  assert.ok((await byName(ps, a).c.get('/api/push/test-log')).data.some((m) => /Xmas cup: you play/.test(m.title)))
  // the friend game knows it's part of the tournament
  const g = (await byName(ps, a).c.get(`/api/friends/games/${real[0].gameId}`)).data
  assert.equal(g.tournament.name, 'Xmas cup')
  await playOut([byName(ps, g.players[0]).c, byName(ps, g.players[1]).c], real[0].gameId, online)
  t = (await owner.get(`/api/tournaments/${t.id}`)).data
  const final = t.matches.find((m) => m.round === 2)
  assert.ok(final && final.gameId, 'final made')
  const gf = (await byName(ps, final.a).c.get(`/api/friends/games/${final.gameId}`)).data
  await playOut([byName(ps, gf.players[0]).c, byName(ps, gf.players[1]).c], final.gameId, online)
  t = (await owner.get(`/api/tournaments/${t.id}`)).data
  assert.equal(t.status, 'done')
  assert.ok(names.includes(t.winner))
  assert.ok([a, b].includes(final.a) || [a, b].includes(final.b))
  const list = (await byName(ps, 'val').c.get('/api/tournaments')).data
  assert.equal(list[0].status, 'done')
})

test('round robin: everyone plays everyone; abandoning counts as a loss', async () => {
  const ps = []
  for (const n of ['wes', 'xia', 'yan']) ps.push({ name: n, c: await signUp(srv.base, n) })
  let t = (await ps[0].c.post('/api/tournaments', { name: 'League', format: 'roundrobin', length: 1, players: ['xia', 'yan'] })).data
  assert.equal(t.matches.length, 3)
  assert.equal(t.table.length, 3)
  for (const m of t.matches) {
    const p = byName(ps, m.a)
    await p.c.post(`/api/friends/games/${m.gameId}/actions`, { version: 0, action: { type: 'abandon' } })
  }
  t = (await ps[0].c.get(`/api/tournaments/${t.id}`)).data
  assert.ok(t.matches.every((m) => m.winner), JSON.stringify(t.matches))
  assert.equal(t.status, 'done')
  assert.equal(t.table.reduce((n, r) => n + r.wins, 0), 3)
  // outsiders can't see it
  const zed = await signUp(srv.base, 'zed')
  assert.equal((await zed.get(`/api/tournaments/${t.id}`)).status, 404)
})
