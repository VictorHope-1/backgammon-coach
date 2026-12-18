// Saved game history. Every finished or abandoned game is saved with its log; its
// review is saved once it has been run, so reopening a past review doesn't need the
// engine. It lives in the browser's localStorage; when signed in to the hosted app,
// each change is also sent to the server, and the server's copy is loaded at sign-in.
import { apiFetch } from './platform'
import type { GameState, MatchState } from './game/match'
import type { BotLevel } from './levels'
import { combineSummaries, type GameReview, type PlayerSummary } from './game/review'

const BASE_KEY = 'bg-coach-history'
const MAX_GAMES = 200

let account: string | null = null
const key = () => (account ? `${BASE_KEY}:${account}` : BASE_KEY)

/** Signed-in username (null when running locally without accounts). */
export function setAccount(username: string | null) {
  account = username
}

/** Replace the local copy with the server's history for the signed-in player. */
export async function pullHistory() {
  if (!account) return
  const started = Date.now()
  const r = await apiFetch('/api/history')
  if (!r.ok) throw new Error(`history ${r.status}`)
  const list = (await r.json()) as HistoryGame[]
  // games saved here while the server was answering (the app doesn't wait for it)
  const have = new Set(list.map((g) => g.id))
  for (const g of loadHistory()) if (g.savedAt >= started && !have.has(g.id)) list.push(g)
  list.sort((a, b) => a.savedAt - b.savedAt || a.number - b.number)
  writeLocal(list)
}

function pushGames(games: HistoryGame[]) {
  if (!account) return
  for (const g of games) {
    apiFetch(`/api/history/games/${encodeURIComponent(g.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(g),
    }).catch(() => {}) // the local copy keeps it; it's sent again the next time the game changes
  }
}

export interface HistoryGame {
  id: string // `${matchId}:${game number}`
  matchId: string
  matchLength: number
  /** Bot level the match was played against (missing = expert, before levels existed). */
  botLevel?: BotLevel
  /** The friend the match was played against; missing for games against gnubg. */
  opponent?: string
  /** Monty's character, when the match was against one (personas.ts). */
  persona?: string
  number: number
  savedAt: number
  /** Match score after this game. */
  score: [number, number]
  /** Set when the match was abandoned during this game. */
  abandoned?: boolean
  /** Set on the last game when a player ran out of time (friend games with a clock). */
  timedOut?: 0 | 1
  game: GameState
  review?: GameReview
}

export function matchIdOf(m: MatchState): string {
  return m.id ?? 'match'
}

export function loadHistory(): HistoryGame[] {
  try {
    const raw = localStorage.getItem(key())
    return raw ? (JSON.parse(raw) as HistoryGame[]) : []
  } catch {
    return []
  }
}

function store(list: HistoryGame[], changed: HistoryGame[] = []) {
  writeLocal(list)
  pushGames(changed)
}

function writeLocal(list: HistoryGame[]) {
  let keep = list.slice(-MAX_GAMES)
  // if the browser runs out of room, drop the oldest games until it fits
  while (keep.length > 0) {
    try {
      localStorage.setItem(key(), JSON.stringify(keep))
      return
    } catch {
      keep = keep.slice(Math.max(1, Math.floor(keep.length / 10)))
    }
  }
}

/** Save every finished game of `m` that isn't saved yet (and refresh the abandoned flag). */
export function recordMatch(m: MatchState) {
  const matchId = matchIdOf(m)
  const g = m.game
  const done: GameState[] = [...m.games, ...(g.phase === 'gameOver' || g.phase === 'matchOver' ? [g] : [])].filter(
    (x) => x.log.length > 0,
  )
  if (done.length === 0) return
  const list = loadHistory()
  const changed = new Set<HistoryGame>()
  const lastNumber = done[done.length - 1].number
  for (const game of done) {
    const id = `${matchId}:${game.number}`
    // the abandon flag goes on the last game saved (an abandoned game with no moves isn't saved)
    const abandoned = m.abandoned && game.number === lastNumber ? true : undefined
    const existing = list.find((h) => h.id === id)
    if (existing) {
      if (existing.game.log.length !== game.log.length) {
        delete existing.review // the game grew since it was reviewed
        existing.game = game
        changed.add(existing)
      }
      if (existing.abandoned !== abandoned) {
        existing.abandoned = abandoned
        changed.add(existing)
      }
      const timedOut = game.number === lastNumber ? m.timedOut : undefined
      if (existing.timedOut !== timedOut) {
        existing.timedOut = timedOut
        changed.add(existing)
      }
      continue
    }
    const h: HistoryGame = { id, matchId, matchLength: m.length, botLevel: m.level, opponent: m.opponent, persona: m.persona, number: game.number, savedAt: Date.now(), score: m.score, abandoned, timedOut: game.number === lastNumber ? m.timedOut : undefined, game }
    list.push(h)
    changed.add(h)
  }
  if (changed.size > 0) store(list, [...changed])
}

/** Keep a finished review with its game. Alternatives' boards are dropped to save space. */
export function saveReview(id: string, review: GameReview) {
  const list = loadHistory()
  const h = list.find((x) => x.id === id)
  if (!h) return
  h.review = {
    ...review,
    decisions: review.decisions.map((d) => ({ ...d, alternatives: d.alternatives.map(({ position: _p, probs: _q, ...a }) => a) })),
  }
  store(list, [h])
}

export function savedReview(id: string): GameReview | undefined {
  return loadHistory().find((x) => x.id === id)?.review
}

export interface HistoryMatch {
  matchId: string
  matchLength: number
  botLevel?: BotLevel
  opponent?: string
  persona?: string
  startedAt: number
  games: HistoryGame[]
  /** Final score as far as it got. */
  score: [number, number]
  abandoned: boolean
  /** Who ran out of time, if anyone. */
  timedOut?: 0 | 1
  /** Summary per player over the games that have been reviewed. */
  reviewed: number
  summary: [PlayerSummary, PlayerSummary]
}

/** History grouped by match, newest first. */
export function historyByMatch(list = loadHistory()): HistoryMatch[] {
  const byId = new Map<string, HistoryGame[]>()
  for (const h of list) byId.set(h.matchId, [...(byId.get(h.matchId) ?? []), h])
  const out: HistoryMatch[] = []
  for (const [matchId, games] of byId) {
    games.sort((a, b) => a.number - b.number)
    const last = games[games.length - 1]
    const reviews = games.map((x) => x.review).filter((r): r is GameReview => !!r)
    out.push({
      matchId,
      matchLength: last.matchLength,
      botLevel: last.botLevel,
      opponent: last.opponent,
      persona: last.persona,
      startedAt: games[0].savedAt,
      games,
      score: last.score,
      abandoned: games.some((x) => x.abandoned),
      timedOut: last.timedOut,
      reviewed: reviews.length,
      summary: [combineSummaries(reviews.map((r) => r.summary[0])), combineSummaries(reviews.map((r) => r.summary[1]))],
    })
  }
  return out.sort((a, b) => b.startedAt - a.startedAt)
}

export function deleteMatch(matchId: string) {
  store(loadHistory().filter((h) => h.matchId !== matchId))
  if (account) apiFetch(`/api/history/matches/${encodeURIComponent(matchId)}`, { method: 'DELETE' }).catch(() => {})
}
