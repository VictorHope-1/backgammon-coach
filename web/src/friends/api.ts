// Talking to the server about friend games (server/server.mjs, /api/friends/*).
import { apiFetch, apiUrl, siteUrl } from '../platform'
import type { ClockControl, OnlineAction, OnlineGameView } from '../game/online'

export interface FriendGameSummary {
  id: string
  code: string
  seat: 0 | 1
  opponent: string | null
  length: number
  /** From this player's side: [me, them]. */
  score: [number, number]
  waiting: boolean
  over: boolean
  abandoned: boolean
  yourTurn: boolean
  rated: boolean
  clock: ClockControl
  /** A friend challenged you and nobody has moved yet. */
  challenge: boolean
  challengeSent: boolean
  updatedAt: number
}

export interface MatchOptions {
  length: number
  clock: ClockControl
  rated: boolean
}

export interface Person {
  username: string
  rating: number
  ratedMatches: number
  wins: number
  losses: number
  lastPlayed: number | null
}

export interface LadderInfo {
  players: { username: string; rating: number; matches: number }[]
  you: { username: string; rating: number; matches: number }
  seeks: { username: string; rating: number; length: number; clock: ClockControl; mine: boolean; at: number }[]
}

export interface InviteInfo {
  host: string
  length: number
  open: boolean
  /** You sent this invite, or you've already joined it. */
  mine: boolean
}

export class ApiError extends Error {
  status: number
  game?: OnlineGameView
  constructor(message: string, status: number, game?: OnlineGameView) {
    super(message)
    this.status = status
    this.game = game
  }
}

async function call<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {}
  let r: Response
  try {
    r = await apiFetch(path, {
      ...rest,
      ...(json !== undefined ? { body: JSON.stringify(json), headers: { 'Content-Type': 'application/json' } } : {}),
    })
  } catch {
    throw new ApiError("Can't reach the server. Check your connection.", 0)
  }
  const data = (r.headers.get('content-type') ?? '').includes('application/json') ? await r.json() : {}
  if (!r.ok) throw new ApiError(data.error ?? `Something went wrong (${r.status}).`, r.status, data.game)
  return data as T
}

export const listFriendGames = () => call<FriendGameSummary[]>('/api/friends/games')
export const createFriendGame = (o: MatchOptions) => call<OnlineGameView>('/api/friends/games', { method: 'POST', json: o })
export const getFriendGame = (id: string) => call<OnlineGameView>(`/api/friends/games/${encodeURIComponent(id)}`)
export const cancelInvite = (id: string) => call<{ ok: true }>(`/api/friends/games/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const inviteInfo = (code: string) => call<InviteInfo>(`/api/friends/invite/${encodeURIComponent(code)}`)
export const joinFriendGame = (code: string) => call<{ id: string }>('/api/friends/join', { method: 'POST', json: { code } })
export const sendAction = (id: string, version: number, action: OnlineAction) =>
  call<OnlineGameView>(`/api/friends/games/${encodeURIComponent(id)}/actions`, { method: 'POST', json: { version, action } })

export const startRematch = (id: string) => call<{ id: string }>(`/api/friends/games/${encodeURIComponent(id)}/rematch`, { method: 'POST' })

export const sendChat = (id: string, text: string) => call<OnlineGameView>(`/api/friends/games/${encodeURIComponent(id)}/chat`, { method: 'POST', json: { text } })
export const declineGame = (id: string) => call<{ ok: true }>(`/api/friends/games/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const listPeople = () => call<Person[]>('/api/friends/people')
export const addPerson = (username: string) => call<{ username: string }>('/api/friends/people', { method: 'POST', json: { username } })
export const removePerson = (username: string) => call<{ ok: true }>(`/api/friends/people/${encodeURIComponent(username)}`, { method: 'DELETE' })
export const challenge = (username: string, o: MatchOptions) => call<{ id: string }>('/api/friends/challenge', { method: 'POST', json: { username, ...o } })
export const getLadder = () => call<LadderInfo>('/api/ladder')
export const seek = (o: { length: number; clock: ClockControl }) => call<{ waiting?: boolean; gameId?: string }>('/api/ladder/seek', { method: 'POST', json: o })
export const seekStatus = () => call<{ waiting?: boolean; gameId?: string; length?: number; clock?: ClockControl }>('/api/ladder/seek')
export const cancelSeek = () => call<{ ok: true }>('/api/ladder/seek', { method: 'DELETE' })

export const eventsUrl = (id: string) => apiUrl(`/api/friends/games/${encodeURIComponent(id)}/events`)

export function inviteLink(code: string): string {
  return siteUrl(`/#/join/${code}`)
}

export interface TournamentMatch {
  round: number
  slot: number
  a: string | null
  b: string | null
  gameId: string | null
  winner: string | null
  /** Match score from a's side. */
  score: [number, number] | null
  bye: boolean
  yours: boolean
}
export interface TournamentView {
  id: string
  name: string
  format: 'knockout' | 'roundrobin'
  length: number
  clock: ClockControl
  status: 'running' | 'done' | 'cancelled'
  owner: string | null
  isOwner: boolean
  winner: string | null
  rounds: number
  players: string[]
  matches: TournamentMatch[]
  table: { username: string; played: number; wins: number; losses: number; points: number }[] | null
}
export interface TournamentSummary {
  id: string
  name: string
  format: 'knockout' | 'roundrobin'
  status: TournamentView['status']
  winner: string | null
  players: number
  yourMatch: string | null
}
export const listTournaments = () => call<TournamentSummary[]>('/api/tournaments')
export const getTournament = (id: string) => call<TournamentView>(`/api/tournaments/${encodeURIComponent(id)}`)
export const createTournament = (o: { name: string; format: 'knockout' | 'roundrobin'; length: number; clock: ClockControl; players: string[] }) =>
  call<TournamentView>('/api/tournaments', { method: 'POST', json: o })
export const cancelTournament = (id: string) => call<TournamentView>(`/api/tournaments/${encodeURIComponent(id)}`, { method: 'DELETE' })
