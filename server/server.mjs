// Gammonly app server, for hosting the app for friends.
//
// - Serves the built web app (web/dist).
// - Accounts: username + PIN or password, or a passkey; signing up needs the invite
//   code in INVITE_CODE. The phone apps sign in with a token instead of the cookie.
// - Saves each player's game history and reviews in SQLite (DATA_DIR/app.db).
// - Forwards /engine/* to the gnubg engine service for signed-in players only.
// - Friend games: invite a friend by link or join code, then play live. The server
//   holds the match and rolls the dice; players get updates over Server-Sent Events.
// - Optionally starts the engine itself (ENGINE_CMD), as a separate, unmodified
//   gnubg process, and restarts it if it stops.
//
// No npm dependencies: Node 22+ built-ins only (node:sqlite, node:crypto, node:http).
import { spawn } from 'node:child_process'
import { randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { promisify } from 'node:util'
import { createGzip } from 'node:zlib'
import { finishRegistration, finishSignIn, isPasskeyError, newChallenge, originOf } from './passkeys.mjs'
import { loadVapid, sendPush } from './push.mjs'
import * as tourney from './tournament.mjs'

const scrypt = promisify(scryptCb)

// The game rules are shared with the web app. Node runs the TypeScript directly
// (type stripping, Node 22.18+), so the server and the app can't disagree on a rule.
const online = await import(new URL('../web/src/game/online.ts', import.meta.url).href)

const PORT = Number(process.env.PORT ?? 8080)
const DATA_DIR = process.env.DATA_DIR ?? './data'
// Usernames (comma-separated, any case) that can open the admin page (#/admin).
const ADMIN_USERS = new Set(
  (process.env.ADMIN_USERS ?? '')
    .split(',')
    .map((u) => u.trim().toLowerCase())
    .filter(Boolean),
)
const isAdmin = (user) => !!user && ADMIN_USERS.has(user.username.toLowerCase())
const STATIC_DIR = resolve(process.env.STATIC_DIR ?? '../web/dist')
const ENGINE_URL = process.env.ENGINE_URL ?? 'http://127.0.0.1:8765'
const INVITE_CODE = process.env.INVITE_CODE ?? ''
const SECURE_COOKIES = process.env.SECURE_COOKIES !== '0'
const SESSION_DAYS = 60
const MAX_BODY = 2_000_000 // one game with its review is well under this

// ---------- database ----------
mkdirSync(DATA_DIR, { recursive: true })
const db = new DatabaseSync(join(DATA_DIR, 'app.db'))
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS login_locks (
    username TEXT PRIMARY KEY COLLATE NOCASE,
    failures INTEGER NOT NULL,
    locked_until INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS learn_progress (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS puzzle_progress (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    data TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS games (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    match_id TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, id)
  );
  CREATE TABLE IF NOT EXISTS friend_games (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    host_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    guest_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    state TEXT NOT NULL,
    version INTEGER NOT NULL,
    abandoned_by INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS friend_games_host ON friend_games (host_id);
  CREATE INDEX IF NOT EXISTS friend_games_guest ON friend_games (guest_id);
`)

/** Add a column to an existing table if an older database doesn't have it yet. */
function addColumn(table, column, type) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all()
  if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
}
// the game a rematch was started as, so the other player can follow it
addColumn('friend_games', 'rematch_id', 'TEXT')
// ratings (FIBS-style, see web/src/game/online.ts), clocks, chat, friends and the ladder
addColumn('users', 'rating', `REAL NOT NULL DEFAULT ${online.START_RATING}`)
addColumn('users', 'experience', 'INTEGER NOT NULL DEFAULT 0')
addColumn('users', 'rated_matches', 'INTEGER NOT NULL DEFAULT 0')
addColumn('friend_games', 'rated', 'INTEGER NOT NULL DEFAULT 0')
addColumn('friend_games', 'clock', 'TEXT')
addColumn('friend_games', 'rating_change', 'TEXT')
addColumn('friend_games', 'challenged', 'INTEGER NOT NULL DEFAULT 0')
db.exec(`
  CREATE TABLE IF NOT EXISTS friends (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    friend_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    wins INTEGER NOT NULL DEFAULT 0,
    losses INTEGER NOT NULL DEFAULT 0,
    last_played INTEGER,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, friend_id)
  );
  CREATE TABLE IF NOT EXISTS chat (
    id INTEGER PRIMARY KEY,
    game_id TEXT NOT NULL REFERENCES friend_games(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS chat_game ON chat (game_id, id);
  CREATE TABLE IF NOT EXISTS seeks (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    length INTEGER NOT NULL,
    clock TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    game_id TEXT
  );
`)
db.exec(`
  CREATE TABLE IF NOT EXISTS tournaments (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    format TEXT NOT NULL,
    length INTEGER NOT NULL,
    clock TEXT NOT NULL,
    status TEXT NOT NULL,
    winner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    finished_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS tournament_players (
    tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    seed INTEGER NOT NULL,
    PRIMARY KEY (tournament_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS tournament_players_user ON tournament_players (user_id);
  CREATE TABLE IF NOT EXISTS tournament_matches (
    tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
    round INTEGER NOT NULL,
    slot INTEGER NOT NULL,
    a_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    b_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    game_id TEXT,
    winner_id INTEGER,
    PRIMARY KEY (tournament_id, round, slot)
  );
  CREATE INDEX IF NOT EXISTS tournament_matches_game ON tournament_matches (game_id);
`)
// how each account signs in: a 4-digit PIN (the old way) or a longer password
addColumn('users', 'secret_kind', "TEXT NOT NULL DEFAULT 'pin'")
db.exec(`
  CREATE TABLE IF NOT EXISTS passkeys (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    public_key BLOB NOT NULL,
    alg INTEGER NOT NULL,
    sign_count INTEGER NOT NULL,
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_used INTEGER
  );
  CREATE INDEX IF NOT EXISTS passkeys_user ON passkeys (user_id);
`)
db.exec(`
  CREATE TABLE IF NOT EXISTS push_subs (
    endpoint TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS push_subs_user ON push_subs (user_id);
`)

const q = {
  adminUsers: db.prepare(
    `SELECT users.username AS username, users.created_at AS joined,
       (SELECT COUNT(*) FROM games WHERE games.user_id = users.id) AS games,
       (SELECT MAX(updated_at) FROM games WHERE games.user_id = users.id) AS lastGame,
       puzzle_progress.data AS puzzles, puzzle_progress.updated_at AS lastPuzzle,
       learn_progress.data AS learn
     FROM users
     LEFT JOIN puzzle_progress ON puzzle_progress.user_id = users.id
     LEFT JOIN learn_progress ON learn_progress.user_id = users.id
     ORDER BY users.created_at`,
  ),
  userByName: db.prepare('SELECT id, username, password_hash FROM users WHERE username = ?'),
  addUser: db.prepare('INSERT INTO users (username, password_hash, created_at, secret_kind) VALUES (?, ?, ?, ?)'),
  account: db.prepare('SELECT id, username, password_hash, secret_kind, created_at FROM users WHERE id = ?'),
  setSecret: db.prepare('UPDATE users SET password_hash = ?, secret_kind = ? WHERE id = ?'),
  dropOtherSessions: db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?'),
  deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
  passkeys: db.prepare('SELECT id, name, created_at AS created, last_used AS lastUsed FROM passkeys WHERE user_id = ? ORDER BY created_at'),
  passkey: db.prepare('SELECT id, user_id, public_key, alg, sign_count FROM passkeys WHERE id = ?'),
  addPasskey: db.prepare('INSERT INTO passkeys (id, user_id, public_key, alg, sign_count, name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'),
  usePasskey: db.prepare('UPDATE passkeys SET sign_count = ?, last_used = ? WHERE id = ?'),
  dropPasskey: db.prepare('DELETE FROM passkeys WHERE id = ? AND user_id = ?'),
  exportGames: db.prepare('SELECT id, match_id AS matchId, data, updated_at AS updated FROM games WHERE user_id = ? ORDER BY updated_at'),
  exportFriendGames: db.prepare(
    `SELECT f.id AS id, f.state AS state, f.created_at AS created_at, f.updated_at AS updated_at,
       h.username AS host, g.username AS guest
     FROM friend_games f JOIN users h ON h.id = f.host_id LEFT JOIN users g ON g.id = f.guest_id
     WHERE f.host_id = ? OR f.guest_id = ? ORDER BY f.created_at`,
  ),
  exportChat: db.prepare('SELECT game_id AS game, text, at FROM chat WHERE user_id = ? ORDER BY at'),
  exportFriends: db.prepare(
    'SELECT users.username AS friend, wins, losses, last_played AS lastPlayed FROM friends JOIN users ON users.id = friend_id WHERE user_id = ?',
  ),
  exportLearn: db.prepare('SELECT data FROM learn_progress WHERE user_id = ?'),
  exportPuzzles: db.prepare('SELECT data FROM puzzle_progress WHERE user_id = ?'),
  exportRating: db.prepare('SELECT rating, experience, rated_matches AS ratedMatches FROM users WHERE id = ?'),
  addSession: db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)'),
  session: db.prepare(
    'SELECT users.id AS id, users.username AS username FROM sessions JOIN users ON users.id = sessions.user_id WHERE token = ? AND expires_at > ?',
  ),
  dropSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
  dropExpired: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
  games: db.prepare('SELECT data FROM games WHERE user_id = ? ORDER BY updated_at'),
  putGame: db.prepare(
    `INSERT INTO games (user_id, id, match_id, data, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (user_id, id) DO UPDATE SET match_id = excluded.match_id, data = excluded.data, updated_at = excluded.updated_at`,
  ),
  dropMatch: db.prepare('DELETE FROM games WHERE user_id = ? AND match_id = ?'),
  lock: db.prepare('SELECT failures, locked_until FROM login_locks WHERE username = ?'),
  putLock: db.prepare(
    `INSERT INTO login_locks (username, failures, locked_until) VALUES (?, ?, ?)
     ON CONFLICT (username) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until`,
  ),
  clearLock: db.prepare('DELETE FROM login_locks WHERE username = ?'),
  friendGame: db.prepare(
    `SELECT f.*, h.username AS host_name, g.username AS guest_name FROM friend_games f
     JOIN users h ON h.id = f.host_id LEFT JOIN users g ON g.id = f.guest_id WHERE f.id = ?`,
  ),
  friendGameByCode: db.prepare(
    `SELECT f.*, h.username AS host_name FROM friend_games f JOIN users h ON h.id = f.host_id WHERE f.code = ?`,
  ),
  friendGamesOf: db.prepare(
    `SELECT f.*, h.username AS host_name, g.username AS guest_name FROM friend_games f
     JOIN users h ON h.id = f.host_id LEFT JOIN users g ON g.id = f.guest_id
     WHERE f.host_id = ? OR f.guest_id = ? ORDER BY f.updated_at DESC LIMIT 50`,
  ),
  addFriendGame: db.prepare(
    'INSERT INTO friend_games (id, code, host_id, guest_id, state, version, created_at, updated_at, rated, clock, challenged) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)',
  ),
  userById: db.prepare('SELECT id, username, rating, experience, rated_matches FROM users WHERE id = ?'),
  setRating: db.prepare('UPDATE users SET rating = ?, experience = experience + ?, rated_matches = rated_matches + 1 WHERE id = ?'),
  setRatingChange: db.prepare('UPDATE friend_games SET rating_change = ? WHERE id = ? AND rating_change IS NULL'),
  clockedGames: db.prepare(`SELECT id FROM friend_games WHERE clock IS NOT NULL AND json_extract(clock, '$.running') IS NOT NULL`),
  addFriend: db.prepare('INSERT INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING'),
  dropFriend: db.prepare('DELETE FROM friends WHERE user_id = ? AND friend_id = ?'),
  friendResult: db.prepare('UPDATE friends SET wins = wins + ?, losses = losses + ?, last_played = ? WHERE user_id = ? AND friend_id = ?'),
  friendsOf: db.prepare(
    `SELECT u.username AS username, u.rating AS rating, u.rated_matches AS ratedMatches, f.wins AS wins, f.losses AS losses, f.last_played AS lastPlayed
     FROM friends f JOIN users u ON u.id = f.friend_id WHERE f.user_id = ? ORDER BY COALESCE(f.last_played, f.created_at) DESC`,
  ),
  addTournament: db.prepare(
    'INSERT INTO tournaments (id, name, owner_id, format, length, clock, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ),
  tournament: db.prepare('SELECT * FROM tournaments WHERE id = ?'),
  tournamentsOf: db.prepare(
    `SELECT t.* FROM tournaments t JOIN tournament_players p ON p.tournament_id = t.id WHERE p.user_id = ? ORDER BY t.created_at DESC LIMIT 30`,
  ),
  addTournamentPlayer: db.prepare('INSERT INTO tournament_players (tournament_id, user_id, seed) VALUES (?, ?, ?)'),
  tournamentPlayers: db.prepare(
    'SELECT p.user_id AS id, p.seed AS seed, u.username AS username FROM tournament_players p JOIN users u ON u.id = p.user_id WHERE p.tournament_id = ? ORDER BY p.seed',
  ),
  addTournamentMatch: db.prepare(
    'INSERT INTO tournament_matches (tournament_id, round, slot, a_id, b_id, game_id, winner_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ),
  tournamentMatches: db.prepare('SELECT * FROM tournament_matches WHERE tournament_id = ? ORDER BY round, slot'),
  tournamentMatchByGame: db.prepare('SELECT * FROM tournament_matches WHERE game_id = ?'),
  setTournamentWinner: db.prepare('UPDATE tournament_matches SET winner_id = ? WHERE tournament_id = ? AND round = ? AND slot = ? AND winner_id IS NULL'),
  finishTournament: db.prepare("UPDATE tournaments SET status = ?, winner_id = ?, finished_at = ? WHERE id = ? AND status = 'running'"),
  chatOf: db.prepare('SELECT user_id, text, at FROM (SELECT * FROM chat WHERE game_id = ? ORDER BY id DESC LIMIT 50) ORDER BY id'),
  addChat: db.prepare('INSERT INTO chat (game_id, user_id, text, at) VALUES (?, ?, ?, ?)'),
  ladder: db.prepare('SELECT username, rating, rated_matches AS matches FROM users WHERE rated_matches > 0 ORDER BY rating DESC LIMIT 200'),
  seekOf: db.prepare('SELECT * FROM seeks WHERE user_id = ?'),
  openSeeks: db.prepare(
    'SELECT s.*, u.username AS username, u.rating AS rating FROM seeks s JOIN users u ON u.id = s.user_id WHERE s.game_id IS NULL AND s.created_at > ? ORDER BY s.created_at',
  ),
  addSeek: db.prepare(
    'INSERT INTO seeks (user_id, length, clock, created_at, game_id) VALUES (?, ?, ?, ?, NULL) ON CONFLICT (user_id) DO UPDATE SET length = excluded.length, clock = excluded.clock, created_at = excluded.created_at, game_id = NULL',
  ),
  matchSeek: db.prepare('UPDATE seeks SET game_id = ? WHERE user_id = ? AND game_id IS NULL'),
  dropSeek: db.prepare('DELETE FROM seeks WHERE user_id = ?'),
  setRematch: db.prepare('UPDATE friend_games SET rematch_id = ?, version = version + 1 WHERE id = ? AND rematch_id IS NULL'),
  joinFriendGame: db.prepare(
    'UPDATE friend_games SET guest_id = ?, version = version + 1, updated_at = ? WHERE id = ? AND guest_id IS NULL',
  ),
  saveFriendGame: db.prepare(
    'UPDATE friend_games SET state = ?, version = ?, abandoned_by = ?, updated_at = ?, clock = ? WHERE id = ? AND version = ?',
  ),
  dropFriendGame: db.prepare('DELETE FROM friend_games WHERE id = ?'),
  // invites nobody took up after a week, and finished games after 30 days (each player
  // keeps their own copy in their history)
  dropOldFriendGames: db.prepare(
    `DELETE FROM friend_games WHERE (guest_id IS NULL AND created_at < ?) OR
       (updated_at < ? AND (abandoned_by IS NOT NULL OR json_extract(state, '$.game.phase') = 'matchOver'))`,
  ),
  pushSubs: db.prepare('SELECT endpoint, p256dh, auth FROM push_subs WHERE user_id = ?'),
  addPushSub: db.prepare(
    `INSERT INTO push_subs (endpoint, user_id, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
  ),
  dropPushSub: db.prepare('DELETE FROM push_subs WHERE endpoint = ?'),
  dropUserPushSub: db.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?'),
  learn: db.prepare('SELECT data FROM learn_progress WHERE user_id = ?'),
  putLearn: db.prepare(
    `INSERT INTO learn_progress (user_id, data, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
  ),
  puzzles: db.prepare('SELECT data FROM puzzle_progress WHERE user_id = ?'),
  putPuzzles: db.prepare(
    `INSERT INTO puzzle_progress (user_id, data, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
  ),
}

// ---------- passwords and sessions ----------
async function hashPassword(pw) {
  const salt = randomBytes(16)
  const key = await scrypt(pw, salt, 64)
  return `scrypt:${salt.toString('base64')}:${key.toString('base64')}`
}

async function checkPassword(pw, stored) {
  const [, salt, key] = stored.split(':')
  const want = Buffer.from(key, 'base64')
  const got = await scrypt(pw, Buffer.from(salt, 'base64'), want.length)
  return timingSafeEqual(want, got)
}

function cookie(name, value, maxAgeSec) {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${SECURE_COOKIES ? '; Secure' : ''}`
}

// The website uses a cookie. The phone apps load the app from the device itself, so
// they can't share the site's cookie: they keep the token and send it as a header
// (or, for live game updates, where EventSource can't set headers, in the URL).
const TOKEN = /^[A-Za-z0-9_-]{20,100}$/
function sessionToken(req) {
  const m = /(?:^|;\s*)bgc_session=([A-Za-z0-9_-]+)/.exec(req.headers.cookie ?? '')
  if (m) return m[1]
  const b = /^Bearer ([A-Za-z0-9_-]+)$/.exec(String(req.headers.authorization ?? ''))
  if (b && TOKEN.test(b[1])) return b[1]
  const url = new URL(req.url ?? '/', 'http://x')
  const qs = url.searchParams.get('session')
  if (qs && url.pathname.endsWith('/events') && TOKEN.test(qs)) return qs
  return null
}

/** The phone apps ask for the session token in the reply. */
const appClient = (req) => req.headers['x-gammonly-app'] === '1'
const signedIn = (req, token, username) => ({ username, ...(appClient(req) ? { token } : {}) })

// Pages the phone apps are served from (Capacitor's iOS and Android web views).
const APP_ORIGINS = new Set(['capacitor://localhost', 'https://localhost', 'http://localhost', ...(process.env.APP_ORIGINS ?? '').split(',').filter(Boolean)])

function currentUser(req) {
  const t = sessionToken(req)
  return t ? (q.session.get(t, Date.now()) ?? null) : null
}

function startSession(res, userId) {
  const token = randomBytes(32).toString('base64url')
  q.addSession.run(token, userId, Date.now() + SESSION_DAYS * 86400_000)
  res.setHeader('Set-Cookie', cookie('bgc_session', token, SESSION_DAYS * 86400))
  return token
}

// Slow down guessing from one address: at most 10 failed attempts per IP per 15 minutes.
const failures = new Map()
function tooManyFailures(ip) {
  const f = failures.get(ip)
  return !!f && f.count >= 10 && Date.now() - f.since < 15 * 60_000
}
function noteFailure(ip) {
  const f = failures.get(ip)
  if (!f || Date.now() - f.since > 15 * 60_000) failures.set(ip, { count: 1, since: Date.now() })
  else f.count++
}

// Accounts sign in with a 4-digit PIN, which is only 10,000 guesses, so each account
// also locks after wrong PINs: 5 wrong = 15 minutes, and the lock doubles with every
// further 5 (30 min, 1 h, ...) up to a day. Kept in the database, so a restart or the
// machine going to sleep doesn't reset it. A correct PIN clears it.
const PIN = /^[0-9]{4}$/
// ...or a password of at least 10 characters, for anyone who wants better than a PIN.
const SECRET_RULE = 'Use exactly 4 numbers for a PIN, or at least 10 characters for a password.'
const secretKind = (pw) =>
  typeof pw !== 'string' ? null : PIN.test(pw) ? 'pin' : pw.length >= 10 && pw.length <= 200 ? 'password' : null
const LOCK_EVERY = 5
const LOCK_BASE_MS = 15 * 60_000
const LOCK_MAX_MS = 24 * 3600_000

function accountLockedFor(username) {
  const l = q.lock.get(username)
  return l && l.locked_until > Date.now() ? l.locked_until - Date.now() : 0
}

function noteWrongPin(username) {
  const l = q.lock.get(username)
  const failures = (l?.failures ?? 0) + 1
  let until = l?.locked_until ?? 0
  if (failures % LOCK_EVERY === 0) {
    const ms = Math.min(LOCK_MAX_MS, LOCK_BASE_MS * 2 ** (failures / LOCK_EVERY - 1))
    until = Date.now() + ms
  }
  q.putLock.run(username, failures, until)
}

function waitText(ms) {
  const min = Math.ceil(ms / 60_000)
  return min >= 90 ? `${Math.ceil(min / 60)} hours` : `${min} minute${min === 1 ? '' : 's'}`
}

// ---------- helpers ----------
function send(res, code, obj) {
  const body = JSON.stringify(obj)
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(body)
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > MAX_BODY) throw Object.assign(new Error('request too large'), { status: 413 })
    chunks.push(c)
  }
  return Buffer.concat(chunks)
}

async function readJson(req) {
  const raw = await readBody(req)
  try {
    return raw.length ? JSON.parse(raw.toString('utf8')) : {}
  } catch {
    throw Object.assign(new Error('invalid JSON'), { status: 400 })
  }
}

// ---------- notifications ----------
const vapid = loadVapid(DATA_DIR)
// push services want a way to reach whoever runs the server; the app's own address will do
const PUSH_SUBJECT = process.env.PUSH_SUBJECT ?? 'https://frosty-grove-201.fly.dev'
const PUSH_OFF = process.env.PUSH_OFF === '1' // tests
/** Messages sent, for the tests (PUSH_OFF=1 keeps them here instead of sending). */
const pushLog = []

/** Tell a player something on every device they've turned reminders on for. */
function notify(userId, message) {
  if (PUSH_OFF) {
    pushLog.push({ userId, ...message })
    return
  }
  for (const s of q.pushSubs.all(userId)) {
    sendPush(vapid, PUSH_SUBJECT, { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, message).then((r) => {
      if (r === 'gone') q.dropPushSub.run(s.endpoint)
    })
  }
}

const clientIp = (req) => (req.headers['fly-client-ip'] ?? req.socket.remoteAddress ?? '?').toString()

// ---------- API ----------
async function api(req, res, path) {
  const ip = clientIp(req)

  if (path === '/api/config' && req.method === 'GET') {
    return send(res, 200, { accounts: true, invite: INVITE_CODE !== '' })
  }

  // who sent a game invite; open to signed-out friends so the join page can say
  const m0 = /^\/api\/friends\/invite\/([A-Za-z0-9-]{1,20})$/.exec(path)
  if (m0 && req.method === 'GET') {
    if (tooManyFailures(ip)) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' })
    const row = q.friendGameByCode.get(online.normaliseCode(m0[1]))
    if (!row) {
      noteFailure(ip)
      return send(res, 404, { error: "That code doesn't match a game. Check it with your friend." })
    }
    const match = JSON.parse(row.state)
    const me = currentUser(req)
    const mine = !!me && (row.host_id === me.id || row.guest_id === me.id)
    return send(res, 200, { host: row.host_name, length: match.length, open: !!openInvite(row.code), mine })
  }

  if (path === '/api/signup' && req.method === 'POST') {
    const { username, password, invite, gameCode } = await readJson(req)
    if (tooManyFailures(ip)) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' })
    // A friend who was sent a game invite can sign up with it instead of the invite
    // code, while the game is still waiting for them.
    const viaGame = !!gameCode && typeof gameCode === 'string' && !!openInvite(gameCode)
    if (!viaGame && (!INVITE_CODE || invite !== INVITE_CODE)) {
      noteFailure(ip)
      return send(res, 403, { error: "That invite code isn't right." })
    }
    if (typeof username !== 'string' || !/^[A-Za-z0-9_.-]{3,20}$/.test(username)) {
      return send(res, 400, { error: 'Pick a username of 3 to 20 letters, numbers, dots, dashes or underscores.' })
    }
    const kind = secretKind(password)
    if (!kind) return send(res, 400, { error: SECRET_RULE })
    if (q.userByName.get(username)) return send(res, 409, { error: 'That username is taken.' })
    const r = q.addUser.run(username, await hashPassword(password), Date.now(), kind)
    const token = startSession(res, Number(r.lastInsertRowid))
    return send(res, 200, signedIn(req, token, username))
  }

  if (path === '/api/login' && req.method === 'POST') {
    const { username, password } = await readJson(req)
    if (tooManyFailures(ip)) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' })
    const u = typeof username === 'string' ? q.userByName.get(username) : null
    const locked = u ? accountLockedFor(u.username) : 0
    if (locked) return send(res, 429, { error: `Too many wrong tries. This account is locked for ${waitText(locked)}.` })
    if (!u || typeof password !== 'string' || password.length > 200 || !(await checkPassword(password, u.password_hash))) {
      noteFailure(ip)
      if (u) noteWrongPin(u.username)
      const nowLocked = u ? accountLockedFor(u.username) : 0
      return send(res, nowLocked ? 429 : 401, {
        error: nowLocked ? `Too many wrong tries. This account is locked for ${waitText(nowLocked)}.` : 'Wrong username, PIN or password.',
      })
    }
    q.clearLock.run(u.username)
    const token = startSession(res, u.id)
    return send(res, 200, signedIn(req, token, u.username))
  }

  if (path === '/api/logout' && req.method === 'POST') {
    const t = sessionToken(req)
    if (t) q.dropSession.run(t)
    res.setHeader('Set-Cookie', cookie('bgc_session', '', 0))
    return send(res, 200, { ok: true })
  }

  // ---------- passkeys: sign in ----------
  if (path === '/api/passkey/login-options' && req.method === 'POST') {
    const { rpId } = originOf(req, SECURE_COOKIES)
    return send(res, 200, { challenge: newChallenge('login'), rpId })
  }
  if (path === '/api/passkey/login' && req.method === 'POST') {
    if (tooManyFailures(ip)) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' })
    const body = await readJson(req)
    const pk = typeof body.id === 'string' ? q.passkey.get(body.id) : null
    if (!pk) {
      noteFailure(ip)
      return send(res, 401, { error: "That passkey isn't linked to an account here. Sign in with your PIN or password, then add it on your account page." })
    }
    try {
      const count = finishSignIn(body, pk, originOf(req, SECURE_COOKIES))
      q.usePasskey.run(count, Date.now(), pk.id)
    } catch (e) {
      if (!isPasskeyError(e)) throw e
      noteFailure(ip)
      return send(res, 401, { error: e.message })
    }
    const u = q.account.get(pk.user_id)
    q.clearLock.run(u.username)
    const token = startSession(res, u.id)
    return send(res, 200, signedIn(req, token, u.username))
  }

  const user = currentUser(req)
  if (path === '/api/me' && req.method === 'GET') {
    return user ? send(res, 200, { username: user.username, admin: isAdmin(user) }) : send(res, 401, { error: 'not signed in' })
  }
  if (!user) return send(res, 401, { error: 'not signed in' })

  // ---------- your account ----------
  if (path === '/api/account' && req.method === 'GET') {
    const u = q.account.get(user.id)
    return send(res, 200, { username: u.username, joined: u.created_at, secret: u.secret_kind, passkeys: q.passkeys.all(user.id) })
  }

  // change your PIN, or switch to a password (or back)
  if (path === '/api/account/secret' && req.method === 'POST') {
    const { current, next } = await readJson(req)
    const u = q.account.get(user.id)
    const locked = accountLockedFor(u.username)
    if (locked) return send(res, 429, { error: `Too many wrong tries. This account is locked for ${waitText(locked)}.` })
    if (typeof current !== 'string' || current.length > 200 || !(await checkPassword(current, u.password_hash))) {
      noteWrongPin(u.username)
      return send(res, 403, { error: "Your current PIN or password isn't right." })
    }
    const kind = secretKind(next)
    if (!kind) return send(res, 400, { error: SECRET_RULE })
    q.setSecret.run(await hashPassword(next), kind, user.id)
    // sign out everywhere else, in case the old one got out
    q.dropOtherSessions.run(user.id, sessionToken(req))
    return send(res, 200, { secret: kind })
  }

  if (path === '/api/passkey/register-options' && req.method === 'POST') {
    const { rpId } = originOf(req, SECURE_COOKIES)
    return send(res, 200, {
      challenge: newChallenge('register', user.id),
      rpId,
      userId: Buffer.from(`gammonly-${user.id}`).toString('base64url'),
      username: user.username,
      exclude: q.passkeys.all(user.id).map((p) => p.id),
    })
  }
  if (path === '/api/passkey/register' && req.method === 'POST') {
    const body = await readJson(req)
    let pk
    try {
      pk = finishRegistration(body, originOf(req, SECURE_COOKIES))
    } catch (e) {
      if (!isPasskeyError(e)) throw e
      return send(res, 400, { error: e.message })
    }
    if (pk.userId !== user.id) return send(res, 403, { error: 'That passkey was started by a different account.' })
    if (q.passkey.get(pk.id)) return send(res, 409, { error: "That passkey's already added." })
    const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 40) : 'Passkey'
    q.addPasskey.run(pk.id, user.id, pk.publicKey, pk.alg, pk.signCount, name, Date.now())
    return send(res, 200, { passkeys: q.passkeys.all(user.id) })
  }
  const mk = /^\/api\/passkey\/([A-Za-z0-9_-]{1,1400})$/.exec(path)
  if (mk && req.method === 'DELETE') {
    q.dropPasskey.run(mk[1], user.id)
    return send(res, 200, { passkeys: q.passkeys.all(user.id) })
  }

  // everything we hold about you, as one JSON file
  if (path === '/api/account/export' && req.method === 'GET') {
    const u = q.account.get(user.id)
    const parse = (row) => (row ? JSON.parse(row.data) : null)
    const data = {
      exported: new Date().toISOString(),
      account: { username: u.username, joined: new Date(u.created_at).toISOString(), signsInWith: u.secret_kind, ...q.exportRating.get(user.id) },
      passkeys: q.passkeys.all(user.id).map((p) => ({ name: p.name, added: p.created, lastUsed: p.lastUsed })),
      games: q.exportGames.all(user.id).map((g) => ({ ...g, data: JSON.parse(g.data) })),
      friendGames: q.exportFriendGames.all(user.id, user.id).map((g) => ({
        id: g.id, host: g.host, guest: g.guest, created: g.created_at, updated: g.updated_at, match: JSON.parse(g.state),
      })),
      chat: q.exportChat.all(user.id),
      friends: q.exportFriends.all(user.id),
      puzzles: parse(q.exportPuzzles.get(user.id)),
      learn: parse(q.exportLearn.get(user.id)),
    }
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="gammonly-${u.username}.json"`,
      'Cache-Control': 'no-store',
    })
    return res.end(JSON.stringify(data, null, 2))
  }

  // delete the account and everything tied to it (games against you go too)
  if (path === '/api/account' && req.method === 'DELETE') {
    const { confirm } = await readJson(req)
    if (typeof confirm !== 'string' || confirm.toLowerCase() !== user.username.toLowerCase()) {
      return send(res, 400, { error: 'Type your username to confirm.' })
    }
    q.deleteUser.run(user.id)
    q.clearLock.run(user.username)
    res.setHeader('Set-Cookie', cookie('bgc_session', '', 0))
    return send(res, 200, { ok: true })
  }

  // admin overview: every account, with a little activity. Never includes PINs.
  if (path === '/api/admin' && req.method === 'GET') {
    if (!isAdmin(user)) return send(res, 403, { error: 'not allowed' })
    const parse = (t) => {
      try {
        return t ? JSON.parse(t) : null
      } catch {
        return null
      }
    }
    const users = q.adminUsers.all().map((r) => {
      const pz = parse(r.puzzles)
      const ln = parse(r.learn)
      return {
        username: r.username,
        joined: r.joined,
        games: r.games,
        puzzleRating: pz && pz.rated > 0 ? pz.rating : null,
        puzzlesTried: pz ? Object.keys(pz.first ?? {}).length : 0,
        lessonsDone: ln ? Object.values(ln.done ?? {}).filter(Boolean).length : 0,
        lastActive: Math.max(r.lastGame ?? 0, r.lastPuzzle ?? 0) || null,
      }
    })
    return send(res, 200, { count: users.length, users })
  }

  if (path === '/api/push/key' && req.method === 'GET') return send(res, 200, { publicKey: vapid.publicKey })
  if (path === '/api/push/subscribe' && req.method === 'POST') {
    const { subscription: sub } = await readJson(req)
    const ok =
      sub && typeof sub.endpoint === 'string' && /^https:\/\//.test(sub.endpoint) && sub.endpoint.length < 1000 &&
      typeof sub.keys?.p256dh === 'string' && typeof sub.keys?.auth === 'string'
    if (!ok) return send(res, 400, { error: 'bad subscription' })
    q.addPushSub.run(sub.endpoint, user.id, sub.keys.p256dh, sub.keys.auth, Date.now())
    return send(res, 200, { ok: true })
  }
  if (path === '/api/push/unsubscribe' && req.method === 'POST') {
    const { endpoint } = await readJson(req)
    if (typeof endpoint === 'string') q.dropUserPushSub.run(endpoint, user.id)
    return send(res, 200, { ok: true })
  }
  if (path === '/api/push/test-log' && req.method === 'GET' && PUSH_OFF) return send(res, 200, pushLog.filter((m) => m.userId === user.id))

  if (path.startsWith('/api/friends/')) return friends(req, res, path, user, ip)
  if (path === '/api/ladder' || path.startsWith('/api/ladder/')) return ladder(req, res, path, user)
  if (path === '/api/tournaments' || path.startsWith('/api/tournaments/')) return tournaments(req, res, path, user)

  if (path === '/api/history' && req.method === 'GET') {
    const rows = q.games.all(user.id)
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    return res.end(`[${rows.map((r) => r.data).join(',')}]`)
  }

  // learning path: lessons done, and whether the player chose to learn or skip
  if (path === '/api/learn' && req.method === 'GET') {
    const row = q.learn.get(user.id)
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    return res.end(row ? row.data : 'null')
  }
  if (path === '/api/learn' && req.method === 'PUT') {
    const p = await readJson(req)
    if (!p || typeof p.done !== 'object' || typeof p.updatedAt !== 'number') return send(res, 400, { error: 'bad progress' })
    q.putLearn.run(user.id, JSON.stringify(p), Date.now())
    return send(res, 200, { ok: true })
  }

  // puzzle rating and attempts: one JSON document per player (web/src/puzzles/progress.ts)
  if (path === '/api/puzzles' && req.method === 'GET') {
    const row = q.puzzles.get(user.id)
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    return res.end(row ? row.data : 'null')
  }
  if (path === '/api/puzzles' && req.method === 'PUT') {
    const p = await readJson(req)
    if (!p || typeof p.rating !== 'number' || typeof p.first !== 'object' || !Array.isArray(p.recent)) return send(res, 400, { error: 'bad progress' })
    q.putPuzzles.run(user.id, JSON.stringify(p), Date.now())
    return send(res, 200, { ok: true })
  }

  let m = /^\/api\/history\/games\/([A-Za-z0-9:%_-]{1,120})$/.exec(path)
  if (m) m[1] = decodeURIComponent(m[1])
  if (m && req.method === 'PUT') {
    const g = await readJson(req)
    if (!g || g.id !== m[1] || typeof g.matchId !== 'string' || !/^[A-Za-z0-9:_-]{1,80}$/.test(g.id)) return send(res, 400, { error: 'bad game' })
    q.putGame.run(user.id, g.id, g.matchId, JSON.stringify(g), Date.now())
    return send(res, 200, { ok: true })
  }

  m = /^\/api\/history\/matches\/([A-Za-z0-9%_-]{1,120})$/.exec(path)
  if (m) m[1] = decodeURIComponent(m[1])
  if (m && req.method === 'DELETE') {
    q.dropMatch.run(user.id, m[1])
    return send(res, 200, { ok: true })
  }

  return send(res, 404, { error: 'not found' })
}

// ---------- friend games ----------
const INVITE_DAYS = 7
const LENGTHS = new Set([1, 3, 5, 7, 9, 11])
const MAX_OPEN_GAMES = 20
const listeners = new Map() // game id -> Set of { res, userId }

const serverDice = () => [1 + randomInt(6), 1 + randomInt(6)]

function newCode() {
  for (;;) {
    let c = ''
    for (let i = 0; i < online.CODE_LENGTH; i++) c += online.CODE_CHARS[randomInt(online.CODE_CHARS.length)]
    if (!q.friendGameByCode.get(c)) return c
  }
}

/** The game behind a join code, if it's still waiting for a friend. */
function openInvite(code) {
  const row = q.friendGameByCode.get(online.normaliseCode(code))
  return row && row.guest_id === null && row.created_at > Date.now() - INVITE_DAYS * 86400_000 ? row : null
}

const seatOf = (row, userId) => (row.host_id === userId ? 0 : row.guest_id === userId ? 1 : null)
const isOnline = (id, userId) => [...(listeners.get(id) ?? [])].some((l) => l.userId === userId)

function viewOf(row, seat) {
  const chat = q.chatOf.all(row.id).map((c) => ({ seat: seatOf(row, c.user_id) ?? 0, text: c.text, at: c.at }))
  return {
    id: row.id,
    code: row.code,
    seat,
    players: [row.host_name, row.guest_name ?? null],
    online: [isOnline(row.id, row.host_id), row.guest_id !== null && isOnline(row.id, row.guest_id)],
    version: row.version,
    abandonedBy: row.abandoned_by ?? undefined,
    rematchId: row.rematch_id ?? undefined,
    rated: !!row.rated,
    clock: row.clock ? JSON.parse(row.clock) : undefined,
    ratingChange: row.rating_change ? JSON.parse(row.rating_change) : undefined,
    now: Date.now(),
    chat,
    match: JSON.parse(row.state),
    tournament: tournamentOfGame(row.id),
  }
}

function tournamentOfGame(gameId) {
  const tm = q.tournamentMatchByGame.get(gameId)
  const t = tm ? q.tournament.get(tm.tournament_id) : null
  return t ? { id: t.id, name: t.name } : undefined
}

function summaryOf(row, userId) {
  const seat = seatOf(row, userId)
  const m = online.matchFor(JSON.parse(row.state), seat)
  const over = m.game.phase === 'matchOver'
  return {
    id: row.id,
    code: row.code,
    seat,
    opponent: seat === 0 ? (row.guest_name ?? null) : row.host_name,
    length: m.length,
    score: m.score,
    waiting: row.guest_id === null,
    over,
    abandoned: row.abandoned_by !== null,
    yourTurn: row.guest_id !== null && !over && online.needsAction(m, 0),
    rated: !!row.rated,
    clock: row.clock ? JSON.parse(row.clock).control : 'none',
    /** A friend challenged you and nobody has moved yet. */
    challenge: !!row.challenged && seat === 1 && row.version === 0,
    /** You challenged them and they haven't started. */
    challengeSent: !!row.challenged && seat === 0 && row.version === 0,
    updatedAt: row.updated_at,
  }
}

/** Send the latest state to everyone watching a game. */
function broadcast(id) {
  const set = listeners.get(id)
  if (!set) return
  const row = q.friendGame.get(id)
  for (const l of set) {
    if (!row) l.res.end('event: gone\ndata: {}\n\n')
    else l.res.write(`data: ${JSON.stringify(viewOf(row, seatOf(row, l.userId)))}\n\n`)
  }
}

/** Remember each other, so you can challenge them again later. */
function befriend(a, b) {
  if (!a || !b || a === b) return
  const now = Date.now()
  q.addFriend.run(a, b, now)
  q.addFriend.run(b, a, now)
}

/** Create a match between two players (the guest may be null: an open invite). */
function createGame(hostId, guestId, length, clockControl, rated, challenged) {
  const id = randomBytes(9).toString('base64url')
  const now = Date.now()
  const clock = online.newClock(clockControl ?? 'none', length, now)
  // tests: a clock that runs out in moments
  if (clock && process.env.TEST_CLOCK_MS) Object.assign(clock, { delay: 0, reserve: [Number(process.env.TEST_CLOCK_MS), Number(process.env.TEST_CLOCK_MS)] })
  q.addFriendGame.run(id, newCode(), hostId, guestId, JSON.stringify(online.newOnlineMatch(id, length)), now, now, rated ? 1 : 0, clock ? JSON.stringify(clock) : null, challenged ? 1 : 0)
  if (guestId) befriend(hostId, guestId)
  return id
}

/** Was any checker moved in this match? Abandoning one that never started costs nothing. */
const started = (m) => m.games.length > 0 || m.game.log.length > 0

/** A match has just ended: update ratings (if rated) and the head-to-head record. */
function settle(row) {
  const fresh = q.friendGame.get(row.id)
  if (!fresh || fresh.guest_id === null || fresh.rating_change) return
  const m = JSON.parse(fresh.state)
  if (m.game.phase !== 'matchOver') return
  let winnerSeat
  const ids = [fresh.host_id, fresh.guest_id]
  if (fresh.abandoned_by !== null) {
    winnerSeat = fresh.abandoned_by === 0 ? 1 : 0
    // walking out of a tournament match counts even if nobody moved
    tournamentResult(fresh.id, ids[winnerSeat])
    if (!started(m)) return
  } else winnerSeat = m.winner
  if (winnerSeat !== 0 && winnerSeat !== 1) return
  tournamentResult(fresh.id, ids[winnerSeat])
  const winner = q.userById.get(ids[winnerSeat])
  const loser = q.userById.get(ids[1 - winnerSeat])
  const now = Date.now()
  q.friendResult.run(1, 0, now, winner.id, loser.id)
  q.friendResult.run(0, 1, now, loser.id, winner.id)
  let change = [0, 0]
  if (fresh.rated) {
    const [gain, loss] = online.ratingChanges(winner.rating, loser.rating, m.length, [winner.experience, loser.experience])
    q.setRating.run(winner.rating + gain, m.length, winner.id)
    q.setRating.run(loser.rating + loss, m.length, loser.id)
    change[winnerSeat] = Math.round(gain * 10) / 10
    change[1 - winnerSeat] = Math.round(loss * 10) / 10
  }
  q.setRatingChange.run(JSON.stringify(change), fresh.id)
}

/** `loser` ran out of time: end the match. Returns false if the game had moved on. */
function timeOut(row, loser) {
  const m = JSON.parse(row.state)
  if (m.game.phase === 'matchOver') return false
  const next = online.timeoutMatch(m, loser)
  const clock = JSON.parse(row.clock)
  clock.reserve[loser] = 0
  clock.running = null
  clock.since = Date.now()
  const r = q.saveFriendGame.run(JSON.stringify(next), row.version + 1, null, Date.now(), JSON.stringify(clock), row.id, row.version)
  if (r.changes === 0) return false
  settle(row)
  broadcast(row.id)
  const names = [row.host_name, row.guest_name]
  const ids = [row.host_id, row.guest_id]
  notify(ids[loser], { title: 'You ran out of time', body: `${names[1 - loser]} wins the match.`, url: `/#/friend/${row.id}`, tag: row.id })
  notify(ids[1 - loser], { title: `${names[loser]} ran out of time`, body: 'You win the match.', url: `/#/friend/${row.id}`, tag: row.id })
  return true
}

function checkClocks() {
  const now = Date.now()
  for (const { id } of q.clockedGames.all()) {
    const row = q.friendGame.get(id)
    const loser = row ? online.flagged(JSON.parse(row.clock), now) : null
    if (loser !== null) timeOut(row, loser)
  }
}

/** After `actor` acted: tell the other player if it's now up to them and they're away. */
function turnNotice(row, actor, before, after, actorName) {
  const otherSeat = actor === 0 ? 1 : 0
  const otherId = otherSeat === 0 ? row.host_id : row.guest_id
  if (!otherId || isOnline(row.id, otherId)) return
  const g = after.game
  const url = `/#/friend/${row.id}`
  let message = null
  if (row.abandoned_by !== null) message = { title: `${actorName} abandoned your match`, body: 'You can still review the games.' }
  else if (g.phase === 'matchOver') message = { title: `${actorName} won the match`, body: `Final score ${after.score[actor]}–${after.score[otherSeat]}.` }
  else if (g.phase === 'doubled' && g.turn === actor) message = { title: `${actorName} doubled to ${g.cube.value * 2}`, body: 'Take or pass?' }
  else if (g.phase === 'gameOver' && before.game.phase !== 'gameOver') message = { title: `Game ${g.number} is over`, body: 'Start the next game when you are ready.' }
  else if ((g.phase === 'preRoll' || g.phase === 'moving') && g.turn === otherSeat && !(before.game.turn === otherSeat && before.game.phase === g.phase))
    message = { title: `Your move against ${actorName}`, body: g.phase === 'moving' ? 'Your dice are rolled.' : 'Your turn to roll.' }
  if (message) notify(otherId, { ...message, url, tag: row.id })
}

const CLOCK_CONTROLS = new Set(['none', 'blitz', 'standard', 'daily'])

// ---------- tournaments ----------
const TOURNAMENT_FORMATS = new Set(['knockout', 'roundrobin'])
const MAX_TOURNAMENT_PLAYERS = { knockout: 16, roundrobin: 8 }

const asLogic = (r) => ({ round: r.round, slot: r.slot, a: r.a_id, b: r.b_id, winner: r.winner_id })

/** Make the friend match for a tournament pairing and tell both players. */
function startTournamentMatch(t, round, slot, a, b) {
  if (b === null || a === null) {
    q.addTournamentMatch.run(t.id, round, slot, a, b, null, a ?? b)
    return
  }
  const gameId = createGame(a, b, t.length, t.clock, false, false)
  q.addTournamentMatch.run(t.id, round, slot, a, b, gameId, null)
  const names = [q.userById.get(a).username, q.userById.get(b).username]
  notify(a, { title: `${t.name}: you play ${names[1]}`, body: `A ${t.length}-point match. Tap to start.`, url: `/#/friend/${gameId}`, tag: gameId })
  notify(b, { title: `${t.name}: you play ${names[0]}`, body: `A ${t.length}-point match. Tap to start.`, url: `/#/friend/${gameId}`, tag: gameId })
}

/** Move a knockout on: make the next matches, or crown the winner. */
function advanceTournament(t) {
  const matches = q.tournamentMatches.all(t.id).map(asLogic)
  const now = Date.now()
  if (t.format === 'knockout') {
    const rounds = tourney.knockoutRounds(q.tournamentPlayers.all(t.id).length)
    for (const m of tourney.knockoutNext(matches, rounds)) startTournamentMatch(t, m.round, m.slot, m.a, m.b)
    const champ = tourney.knockoutWinner(q.tournamentMatches.all(t.id).map(asLogic), rounds)
    if (champ != null) q.finishTournament.run('done', champ, now, t.id)
  } else if (tourney.roundRobinDone(matches)) {
    const players = q.tournamentPlayers.all(t.id).map((p) => p.id)
    const top = tourney.standings(players, matches, tournamentPoints(t.id))[0]
    q.finishTournament.run('done', top?.id ?? null, now, t.id)
  }
  const done = q.tournament.get(t.id)
  if (done.status === 'done' && done.winner_id) {
    const champ = q.userById.get(done.winner_id)
    for (const p of q.tournamentPlayers.all(t.id))
      notify(p.id, { title: `${t.name} is over`, body: p.id === champ.id ? 'You won it!' : `${champ.username} won it.`, url: `/#/tournament/${t.id}`, tag: t.id })
  }
}

/** Points each player won in each round-robin match, for the tie-break. */
function tournamentPoints(id) {
  const out = new Map()
  for (const r of q.tournamentMatches.all(id)) {
    if (!r.game_id) continue
    const g = q.friendGame.get(r.game_id)
    if (!g) continue
    const score = JSON.parse(g.state).score ?? [0, 0]
    out.set(`${r.round}:${r.slot}:${g.host_id}`, score[0])
    out.set(`${r.round}:${r.slot}:${g.guest_id}`, score[1])
  }
  return out
}

/** A friend match ended: if it's a tournament match, record it and move the tournament on. */
function tournamentResult(gameId, winnerId) {
  const tm = q.tournamentMatchByGame.get(gameId)
  if (!tm || tm.winner_id !== null) return
  const t = q.tournament.get(tm.tournament_id)
  if (!t || t.status !== 'running') return
  q.setTournamentWinner.run(winnerId, t.id, tm.round, tm.slot)
  advanceTournament(t)
}

function tournamentView(t, userId) {
  const players = q.tournamentPlayers.all(t.id)
  const name = new Map(players.map((p) => [p.id, p.username]))
  const rows = q.tournamentMatches.all(t.id)
  const matches = rows.map((r) => {
    const g = r.game_id ? q.friendGame.get(r.game_id) : null
    const state = g ? JSON.parse(g.state) : null
    // score from a's side
    const score = state ? (g.host_id === r.a_id ? state.score : [state.score[1], state.score[0]]) : null
    return {
      round: r.round,
      slot: r.slot,
      a: name.get(r.a_id) ?? null,
      b: name.get(r.b_id) ?? null,
      gameId: r.game_id,
      winner: r.winner_id === null ? null : (name.get(r.winner_id) ?? null),
      score,
      bye: r.b_id === null && r.game_id === null,
      yours: r.a_id === userId || r.b_id === userId,
    }
  })
  const table =
    t.format === 'roundrobin'
      ? tourney.standings(players.map((p) => p.id), rows.map(asLogic), tournamentPoints(t.id)).map((r) => ({ ...r, id: undefined, username: name.get(r.id) }))
      : null
  return {
    id: t.id,
    name: t.name,
    format: t.format,
    length: t.length,
    clock: t.clock,
    status: t.status,
    owner: name.get(t.owner_id) ?? null,
    isOwner: t.owner_id === userId,
    winner: t.winner_id ? (name.get(t.winner_id) ?? null) : null,
    rounds: t.format === 'knockout' ? tourney.knockoutRounds(players.length) : Math.max(0, ...rows.map((r) => r.round)),
    players: players.map((p) => p.username),
    matches,
    table,
    createdAt: t.created_at,
  }
}

async function tournaments(req, res, path, user) {
  if (path === '/api/tournaments' && req.method === 'GET') {
    return send(
      res,
      200,
      q.tournamentsOf.all(user.id).map((t) => {
        const v = tournamentView(t, user.id)
        const next = v.matches.find((m) => m.yours && !m.winner && m.gameId)
        return { id: v.id, name: v.name, format: v.format, status: v.status, winner: v.winner, players: v.players.length, yourMatch: next?.gameId ?? null }
      }),
    )
  }
  if (path === '/api/tournaments' && req.method === 'POST') {
    const { name, format, length, clock = 'none', players } = await readJson(req)
    const title = typeof name === 'string' ? name.trim().slice(0, 40) : ''
    if (!title) return send(res, 400, { error: 'Give the tournament a name.' })
    if (!TOURNAMENT_FORMATS.has(format)) return send(res, 400, { error: 'Pick knockout or round robin.' })
    if (!LENGTHS.has(length)) return send(res, 400, { error: 'Pick a match length.' })
    if (!CLOCK_CONTROLS.has(clock)) return send(res, 400, { error: 'Pick a clock.' })
    if (!Array.isArray(players)) return send(res, 400, { error: 'Pick who is playing.' })
    const ids = [user.id]
    for (const n of players) {
      const u = typeof n === 'string' ? q.userByName.get(n) : null
      if (!u) return send(res, 404, { error: `There's nobody called ${String(n).slice(0, 20)}.` })
      if (!ids.includes(u.id)) ids.push(u.id)
    }
    if (ids.length < 3) return send(res, 400, { error: 'A tournament needs at least three players, you included.' })
    if (ids.length > MAX_TOURNAMENT_PLAYERS[format]) return send(res, 400, { error: `That's too many for a ${format === 'knockout' ? 'knockout' : 'round robin'}. The most is ${MAX_TOURNAMENT_PLAYERS[format]}.` })
    const id = randomBytes(9).toString('base64url')
    const order = tourney.shuffle(ids)
    db.exec('BEGIN')
    try {
      q.addTournament.run(id, title, user.id, format, length, clock, 'running', Date.now())
      order.forEach((uid, i) => q.addTournamentPlayer.run(id, uid, i + 1))
      for (const uid of ids) for (const other of ids) if (uid < other) befriend(uid, other)
      const t = q.tournament.get(id)
      const first = format === 'knockout' ? tourney.knockoutFirstRound(order) : tourney.roundRobin(order)
      for (const m of first) startTournamentMatch(t, m.round, m.slot, m.a, m.b)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    advanceTournament(q.tournament.get(id)) // byes may already fill round 2
    return send(res, 200, tournamentView(q.tournament.get(id), user.id))
  }
  const m = /^\/api\/tournaments\/([A-Za-z0-9_-]{1,40})$/.exec(path)
  if (!m) return send(res, 404, { error: 'not found' })
  const t = q.tournament.get(m[1])
  const inIt = t && q.tournamentPlayers.all(t.id).some((p) => p.id === user.id)
  if (!t || !inIt) return send(res, 404, { error: "That tournament doesn't exist, or you're not in it." })
  if (req.method === 'GET') return send(res, 200, tournamentView(t, user.id))
  if (req.method === 'DELETE') {
    if (t.owner_id !== user.id) return send(res, 403, { error: 'Only the person who set it up can call it off.' })
    q.finishTournament.run('cancelled', null, Date.now(), t.id)
    return send(res, 200, tournamentView(q.tournament.get(t.id), user.id))
  }
  return send(res, 405, { error: 'method not allowed' })
}
const SEEK_MINUTES = 30
const chatTimes = new Map() // user id -> last message time

async function friends(req, res, path, user, ip) {
  if (path === '/api/friends/games' && req.method === 'GET') {
    return send(res, 200, q.friendGamesOf.all(user.id, user.id).map((r) => summaryOf(r, user.id)))
  }

  if (path === '/api/friends/games' && req.method === 'POST') {
    const { length, clock = 'none', rated = false } = await readJson(req)
    if (!LENGTHS.has(length)) return send(res, 400, { error: 'Pick a match length.' })
    if (!CLOCK_CONTROLS.has(clock)) return send(res, 400, { error: 'Pick a clock.' })
    const mine = q.friendGamesOf.all(user.id, user.id).filter((r) => !summaryOf(r, user.id).over)
    if (mine.length >= MAX_OPEN_GAMES) return send(res, 429, { error: 'You have too many games going. Finish or cancel some first.' })
    const id = createGame(user.id, null, length, clock, !!rated, false)
    return send(res, 200, viewOf(q.friendGame.get(id), 0))
  }

  // people you've played or added, with your record against them
  if (path === '/api/friends/people' && req.method === 'GET') {
    return send(res, 200, q.friendsOf.all(user.id).map((f) => ({ ...f, rating: Math.round(f.rating) })))
  }
  if (path === '/api/friends/people' && req.method === 'POST') {
    const { username } = await readJson(req)
    const them = typeof username === 'string' ? q.userByName.get(username.trim()) : null
    if (!them) return send(res, 404, { error: "There's nobody with that username." })
    if (them.id === user.id) return send(res, 400, { error: "That's you." })
    q.addFriend.run(user.id, them.id, Date.now())
    return send(res, 200, { username: them.username })
  }
  const pm = /^\/api\/friends\/people\/([A-Za-z0-9_.-]{1,20})$/.exec(path)
  if (pm && req.method === 'DELETE') {
    const them = q.userByName.get(pm[1])
    if (them) q.dropFriend.run(user.id, them.id)
    return send(res, 200, { ok: true })
  }

  // challenge someone directly: the match is set up with both of you in it
  if (path === '/api/friends/challenge' && req.method === 'POST') {
    const { username, length, clock = 'none', rated = true } = await readJson(req)
    const them = typeof username === 'string' ? q.userByName.get(username) : null
    if (!them || them.id === user.id) return send(res, 404, { error: "There's nobody with that username." })
    if (!LENGTHS.has(length)) return send(res, 400, { error: 'Pick a match length.' })
    if (!CLOCK_CONTROLS.has(clock)) return send(res, 400, { error: 'Pick a clock.' })
    const mine = q.friendGamesOf.all(user.id, user.id).filter((r) => !summaryOf(r, user.id).over)
    if (mine.length >= MAX_OPEN_GAMES) return send(res, 429, { error: 'You have too many games going. Finish or cancel some first.' })
    const id = createGame(user.id, them.id, length, clock, !!rated, true)
    const what = `${length}-point${clock !== 'none' ? ` ${online.CLOCKS[clock].name.toLowerCase()}` : ''}${rated ? ' rated' : ''} match`
    notify(them.id, { title: `${user.username} challenged you`, body: `A ${what}. Tap to play, or decline it.`, url: `/#/friend/${id}`, tag: id })
    return send(res, 200, { id })
  }

  if (path === '/api/friends/join' && req.method === 'POST') {
    const { code } = await readJson(req)
    if (tooManyFailures(ip)) return send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' })
    const row = typeof code === 'string' ? q.friendGameByCode.get(online.normaliseCode(code)) : null
    if (!row) {
      noteFailure(ip)
      return send(res, 404, { error: "That code doesn't match a game. Check it with your friend." })
    }
    if (row.host_id === user.id || row.guest_id === user.id) return send(res, 200, { id: row.id })
    if (row.guest_id !== null) return send(res, 409, { error: 'Someone has already joined that game.' })
    if (!openInvite(row.code)) return send(res, 410, { error: 'That invite has run out. Ask your friend for a new one.' })
    const r = q.joinFriendGame.run(user.id, Date.now(), row.id)
    if (r.changes === 0) return send(res, 409, { error: 'Someone has already joined that game.' })
    befriend(row.host_id, user.id)
    broadcast(row.id)
    if (!isOnline(row.id, row.host_id))
      notify(row.host_id, { title: `${user.username} joined your game`, body: 'Roll to start whenever you like.', url: `/#/friend/${row.id}`, tag: row.id })
    return send(res, 200, { id: row.id })
  }

  const m = /^\/api\/friends\/games\/([A-Za-z0-9_-]{1,40})(\/events|\/actions|\/rematch|\/chat)?$/.exec(path)
  if (!m) return send(res, 404, { error: 'not found' })
  const id = m[1]
  let row = q.friendGame.get(id)
  const seat = row ? seatOf(row, user.id) : null
  if (!row || seat === null) return send(res, 404, { error: "That game doesn't exist any more." })

  // a clock that has run out ends the match before anything else happens
  if (row.clock && online.flagged(JSON.parse(row.clock), Date.now()) !== null) {
    timeOut(row, online.flagged(JSON.parse(row.clock), Date.now()))
    row = q.friendGame.get(id)
  }

  if (!m[2] && req.method === 'GET') return send(res, 200, viewOf(row, seat))

  // cancel an invite nobody has taken up, or turn down (or take back) a challenge
  if (!m[2] && req.method === 'DELETE') {
    const declinable = row.challenged && row.version === 0
    if (!(declinable || (seat === 0 && row.guest_id === null))) return send(res, 409, { error: 'Your friend has joined, so abandon the match instead.' })
    q.dropFriendGame.run(id)
    broadcast(id)
    if (declinable) {
      const otherId = seat === 0 ? row.guest_id : row.host_id
      notify(otherId, { title: seat === 1 ? `${user.username} turned down your challenge` : `${user.username} took back their challenge`, body: '', url: '/#/', tag: id })
    }
    return send(res, 200, { ok: true })
  }

  // live updates: the current state now, then again after every change
  if (m[2] === '/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    res.write('retry: 3000\n\n')
    const l = { res, userId: user.id }
    if (!listeners.has(id)) listeners.set(id, new Set())
    listeners.get(id).add(l)
    broadcast(id) // also tells the other player this one is here
    // a comment every 20 s keeps proxies from closing a quiet connection
    const ping = setInterval(() => res.write(': ping\n\n'), 20_000)
    req.on('close', () => {
      clearInterval(ping)
      const set = listeners.get(id)
      set?.delete(l)
      if (set?.size === 0) listeners.delete(id)
      else broadcast(id)
    })
    return
  }

  if (m[2] === '/chat' && req.method === 'POST') {
    const { text } = await readJson(req)
    const t = typeof text === 'string' ? text.trim().replace(/\s+/g, ' ') : ''
    if (!t || t.length > 200) return send(res, 400, { error: 'Messages can be up to 200 characters.' })
    if (row.guest_id === null) return send(res, 409, { error: "Your friend hasn't joined yet." })
    const last = chatTimes.get(user.id) ?? 0
    if (Date.now() - last < 700) return send(res, 429, { error: 'Slow down a little.' })
    chatTimes.set(user.id, Date.now())
    q.addChat.run(id, user.id, t, Date.now())
    broadcast(id)
    const otherId = seat === 0 ? row.guest_id : row.host_id
    if (!isOnline(id, otherId)) notify(otherId, { title: user.username, body: t, url: `/#/friend/${id}`, tag: `${id}-chat` })
    return send(res, 200, viewOf(q.friendGame.get(id), seat))
  }

  // a new match against the same friend, both already seated; the other player is
  // told through the old game, so both screens can jump to it
  if (m[2] === '/rematch' && req.method === 'POST') {
    const over = row.abandoned_by !== null || JSON.parse(row.state).game.phase === 'matchOver'
    if (!over || row.guest_id === null) return send(res, 409, { error: 'Finish this match first.' })
    if (row.rematch_id && q.friendGame.get(row.rematch_id)) return send(res, 200, { id: row.rematch_id })
    const opponent = seat === 0 ? row.guest_id : row.host_id
    const length = JSON.parse(row.state).length
    const control = row.clock ? JSON.parse(row.clock).control : 'none'
    const id2 = createGame(user.id, opponent, length, control, !!row.rated, false)
    if (q.setRematch.run(id2, id).changes === 0) {
      // the other player asked at the same moment: use theirs
      q.dropFriendGame.run(id2)
      return send(res, 200, { id: q.friendGame.get(id).rematch_id })
    }
    broadcast(id)
    if (!isOnline(id, opponent)) notify(opponent, { title: `${user.username} wants a rematch`, body: `A new ${length}-point match is ready.`, url: `/#/friend/${id2}`, tag: id2 })
    return send(res, 200, { id: id2 })
  }

  if (m[2] === '/actions' && req.method === 'POST') {
    const { version, action } = await readJson(req)
    if (version !== row.version) return send(res, 409, { error: 'The game moved on. Try again.', game: viewOf(row, seat) })
    if (row.guest_id === null) return send(res, 409, { error: "Your friend hasn't joined yet." })
    if (row.abandoned_by !== null) return send(res, 409, { error: 'This match was abandoned.' })
    const before = JSON.parse(row.state)
    if (before.timedOut !== undefined) return send(res, 409, { error: 'Time ran out.', game: viewOf(row, seat) })
    let next
    try {
      next = online.applyAction(before, seat, action ?? {}, serverDice)
    } catch (e) {
      return send(res, 400, { error: e.message, game: viewOf(row, seat) })
    }
    const now = Date.now()
    const clock = row.clock ? online.chargeClock(JSON.parse(row.clock), now, next) : null
    const abandonedBy = action.type === 'abandon' ? seat : null
    const r = q.saveFriendGame.run(JSON.stringify(next), row.version + 1, abandonedBy, now, clock ? JSON.stringify(clock) : null, id, row.version)
    if (r.changes === 0) return send(res, 409, { error: 'The game moved on. Try again.', game: viewOf(q.friendGame.get(id), seat) })
    if (next.game.phase === 'matchOver') settle(row)
    broadcast(id)
    const saved = q.friendGame.get(id)
    turnNotice(saved, seat, before, next, user.username)
    return send(res, 200, viewOf(saved, seat))
  }

  return send(res, 404, { error: 'not found' })
}

// ---------- ladder: ratings table and finding an opponent ----------
async function ladder(req, res, path, user) {
  const since = Date.now() - SEEK_MINUTES * 60_000
  if (path === '/api/ladder' && req.method === 'GET') {
    const me = q.userById.get(user.id)
    return send(res, 200, {
      players: q.ladder.all().map((p) => ({ ...p, rating: Math.round(p.rating) })),
      you: { username: me.username, rating: Math.round(me.rating), matches: me.rated_matches },
      seeks: q.openSeeks.all(since).map((s) => ({ username: s.username, rating: Math.round(s.rating), length: s.length, clock: s.clock, mine: s.user_id === user.id, at: s.created_at })),
    })
  }
  if (path === '/api/ladder/seek' && req.method === 'GET') {
    const s = q.seekOf.get(user.id)
    if (s?.game_id) {
      q.dropSeek.run(user.id)
      return send(res, 200, { gameId: s.game_id })
    }
    return send(res, 200, { waiting: !!s && s.created_at > since, length: s?.length, clock: s?.clock })
  }
  if (path === '/api/ladder/seek' && req.method === 'DELETE') {
    q.dropSeek.run(user.id)
    return send(res, 200, { ok: true })
  }
  if (path === '/api/ladder/seek' && req.method === 'POST') {
    const { length, clock = 'none' } = await readJson(req)
    if (!LENGTHS.has(length)) return send(res, 400, { error: 'Pick a match length.' })
    if (!CLOCK_CONTROLS.has(clock)) return send(res, 400, { error: 'Pick a clock.' })
    // someone already waiting for the same kind of match? play them
    const other = q.openSeeks.all(since).find((s) => s.user_id !== user.id && s.length === length && s.clock === clock)
    if (other) {
      const id = createGame(other.user_id, user.id, length, clock, true, false)
      if (q.matchSeek.run(id, other.user_id).changes === 0) {
        q.dropFriendGame.run(id)
        return send(res, 409, { error: 'Someone else got there first. Try again.' })
      }
      q.dropSeek.run(user.id)
      notify(other.user_id, { title: `Found you an opponent: ${user.username}`, body: `Your ${length}-point rated match is ready.`, url: `/#/friend/${id}`, tag: id })
      return send(res, 200, { gameId: id })
    }
    q.addSeek.run(user.id, length, clock, Date.now())
    return send(res, 200, { waiting: true })
  }
  return send(res, 404, { error: 'not found' })
}

// ---------- engine proxy ----------
async function engine(req, res, path) {
  if (!currentUser(req)) return send(res, 401, { error: 'not signed in' })
  const target = ENGINE_URL + path.replace(/^\/engine/, '')
  try {
    const body = req.method === 'POST' ? await readBody(req) : undefined
    const r = await fetch(target, { method: req.method, body, headers: { 'Content-Type': 'application/json' } })
    res.writeHead(r.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(Buffer.from(await r.arrayBuffer()))
  } catch (e) {
    send(res, 502, { error: `engine unavailable: ${e.message}` })
  }
}

// ---------- static files ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.apk': 'application/vnd.android.package-archive',
}

const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest', '.wasm'])

function serveStatic(req, res, path) {
  let file = normalize(join(STATIC_DIR, decodeURIComponent(path)))
  if (!file.startsWith(STATIC_DIR)) return send(res, 400, { error: 'bad path' })
  // a folder with its own page (e.g. /android, the phone app download)
  if (existsSync(file) && statSync(file).isDirectory() && existsSync(join(file, 'index.html'))) file = join(file, 'index.html')
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(STATIC_DIR, 'index.html')
  if (!existsSync(file)) return send(res, 404, { error: 'web app not built' })
  const st = statSync(file)
  const hashed = path.startsWith('/assets/')
  const ext = extname(file)
  const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`
  const gzip = COMPRESSIBLE.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')
  const headers = {
    'Content-Type': TYPES[ext] ?? 'application/octet-stream',
    // the service worker file must never be cached, or the installed app won't update
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    ETag: etag,
    Vary: 'Accept-Encoding',
  }
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers)
    return res.end()
  }
  if (gzip) headers['Content-Encoding'] = 'gzip'
  if (ext === '.apk') headers['Content-Disposition'] = 'attachment; filename="gammonly.apk"'
  res.writeHead(200, headers)
  if (req.method === 'HEAD') return res.end()
  const stream = createReadStream(file)
  ;(gzip ? stream.pipe(createGzip()) : stream).pipe(res)
}

// ---------- server ----------
const server = createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname
  const origin = req.headers.origin
  if (origin && APP_ORIGINS.has(origin) && (path.startsWith('/api/') || path.startsWith('/engine/') || path === '/android/version.json')) {
    // the phone apps sign in with a token header, never a cookie, so no credentials here
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Gammonly-App',
        'Access-Control-Max-Age': '86400',
      })
      return res.end()
    }
  }
  try {
    if (path === '/healthz') return send(res, 200, { ok: true })
    if (path.startsWith('/api/')) return await api(req, res, path)
    if (path.startsWith('/engine/')) return await engine(req, res, path)
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' })
    return serveStatic(req, res, path)
  } catch (e) {
    if (!res.headersSent) send(res, e.status ?? 500, { error: e.status ? e.message : 'server error' })
    if (!e.status) console.error(e)
  }
})

// ---------- engine process ----------
function startEngine() {
  const cmd = process.env.ENGINE_CMD
  if (!cmd) return
  const child = spawn(cmd, { shell: true, stdio: 'inherit', env: { ...process.env, ENGINE_LOCAL: '1' } })
  child.on('exit', (code) => {
    console.error(`engine exited (${code}); restarting in 2s`)
    setTimeout(startEngine, 2000)
  })
}

if (!INVITE_CODE) console.warn('INVITE_CODE is not set: nobody can sign up.')
setInterval(checkClocks, 2000).unref()
setInterval(() => {
  q.dropExpired.run(Date.now())
  q.dropOldFriendGames.run(Date.now() - INVITE_DAYS * 86400_000, Date.now() - 30 * 86400_000)
}, 3600_000).unref()
startEngine()
server.listen(PORT, () => console.log(`Gammonly server on :${PORT}`))
