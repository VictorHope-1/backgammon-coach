// Talking to the server about friend games (server/server.mjs, /api/friends/*).
import type { OnlineAction, OnlineGameView } from '../game/online'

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
  updatedAt: number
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
    r = await fetch(path, {
      credentials: 'same-origin',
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
export const createFriendGame = (length: number) => call<OnlineGameView>('/api/friends/games', { method: 'POST', json: { length } })
export const getFriendGame = (id: string) => call<OnlineGameView>(`/api/friends/games/${encodeURIComponent(id)}`)
export const cancelInvite = (id: string) => call<{ ok: true }>(`/api/friends/games/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const inviteInfo = (code: string) => call<InviteInfo>(`/api/friends/invite/${encodeURIComponent(code)}`)
export const joinFriendGame = (code: string) => call<{ id: string }>('/api/friends/join', { method: 'POST', json: { code } })
export const sendAction = (id: string, version: number, action: OnlineAction) =>
  call<OnlineGameView>(`/api/friends/games/${encodeURIComponent(id)}/actions`, { method: 'POST', json: { version, action } })

export const startRematch = (id: string) => call<{ id: string }>(`/api/friends/games/${encodeURIComponent(id)}/rematch`, { method: 'POST' })

export const eventsUrl = (id: string) => `/api/friends/games/${encodeURIComponent(id)}/events`

export function inviteLink(code: string): string {
  return `${location.origin}/#/join/${code}`
}
