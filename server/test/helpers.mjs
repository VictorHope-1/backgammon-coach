// Starts the real server on a free port with an empty database, for the API tests.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const freePort = () =>
  new Promise((ok) => {
    const s = createServer().listen(0, () => {
      const { port } = s.address()
      s.close(() => ok(port))
    })
  })

export async function startServer(env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'gammonly-test-'))
  const port = await freePort()
  const child = spawn(process.execPath, [new URL('../server.mjs', import.meta.url).pathname], {
    env: { ...process.env, PORT: String(port), DATA_DIR: dir, INVITE_CODE: 'letmein', SECURE_COOKIES: '0', ENGINE_CMD: '', ENGINE_URL: 'http://127.0.0.1:1', NODE_NO_WARNINGS: '1', PUSH_OFF: '1', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  child.stdout.on('data', (d) => (log += d))
  child.stderr.on('data', (d) => (log += d))
  const base = `http://127.0.0.1:${port}`
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/healthz`)).ok) break
    } catch {
      await new Promise((r) => setTimeout(r, 100))
    }
  }
  return {
    base,
    dir,
    log: () => log,
    async stop() {
      child.kill()
      await new Promise((r) => child.once('exit', r))
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

/** A signed-in player: keeps its session cookie between calls. */
export function client(base) {
  let cookie = ''
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const set = r.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]
    const type = r.headers.get('content-type') ?? ''
    const data = type.includes('json') ? await r.json() : await r.text()
    return { status: r.status, data }
  }
  return {
    get: (p, h) => call('GET', p, undefined, h),
    post: (p, b = {}, h) => call('POST', p, b, h),
    put: (p, b, h) => call('PUT', p, b, h),
    del: (p, b, h) => call('DELETE', p, b, h),
    cookie: () => cookie,
  }
}

export async function signUp(base, username, pin = '1234') {
  const c = client(base)
  const r = await c.post('/api/signup', { username, password: pin, invite: 'letmein' })
  if (r.status !== 200) throw new Error(`signup ${username}: ${JSON.stringify(r.data)}`)
  return c
}

/** Play actions until the match is over, always taking the first legal move. */
export async function playOut(players, id, online) {
  for (let n = 0; n < 4000; n++) {
    const v = (await players[0].get(`/api/friends/games/${id}`)).data
    const m = v.match
    if (m.game.phase === 'matchOver') return v
    const seat = online.needsAction(m, 0) ? 0 : 1
    const p = players[seat]
    const view = online.matchFor(m, seat)
    const g = m.game
    let action
    if (g.phase === 'opening') action = { type: 'start' }
    else if (g.phase === 'gameOver') action = { type: 'next' }
    else if (g.phase === 'preRoll') action = { type: 'roll' }
    else if (g.phase === 'doubled') action = { type: 'take' }
    else {
      const { legalSequences } = await import('../../web/src/game/rules.ts')
      const seqs = legalSequences(m.game.pos, seat, g.dice)
      action = { type: 'move', steps: seqs.length ? seqs[0].steps.map((s) => ({ from: s.from, to: s.to })) : [] }
      void view
    }
    const r = await p.post(`/api/friends/games/${id}/actions`, { version: v.version, action })
    if (r.status !== 200) throw new Error(`action ${JSON.stringify(action)}: ${JSON.stringify(r.data)}`)
  }
  throw new Error('match did not finish')
}
