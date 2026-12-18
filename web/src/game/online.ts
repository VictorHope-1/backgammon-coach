// Games between two friends, played through the server (server/server.mjs).
//
// The server keeps the one true copy of the match and applies every action with
// applyAction(), so dice are rolled on the server and nobody can move out of turn.
// Seat 0 is the player who sent the invite, seat 1 is the friend who joined.
//
// The rest of the app always shows the board from player 0's side, so the friend
// in seat 1 sees the match through flipMatch(), which swaps the two players.
// Imports carry the .ts extension because Node runs this file directly on the server.
import {
  abandonMatch,
  canDouble,
  double,
  drop,
  newMatch,
  nextGame,
  openingRoll,
  playMove,
  roll,
  take,
  type Cube,
  type Dice,
  type GameState,
  type LogEntry,
  type MatchState,
} from './match.ts'
import { legalSequences, other, type Player, type Position, type Step } from './rules.ts'

export type Seat = Player

export type OnlineAction =
  | { type: 'start' }
  | { type: 'roll' }
  | { type: 'double' }
  | { type: 'take' }
  | { type: 'drop' }
  | { type: 'move'; steps: { from: number; to: number }[] }
  | { type: 'next' }
  | { type: 'abandon' }

/** What the server sends each player about a friend game. */
export interface OnlineGameView {
  id: string
  code: string
  /** The player this copy was sent to. */
  seat: Seat
  /** Usernames by seat; the guest is null until someone joins. */
  players: [string, string | null]
  /** Who has the game open right now, by seat. */
  online: [boolean, boolean]
  /** Goes up by one with every action. */
  version: number
  /** Set when a player abandoned the match. */
  abandonedBy?: Seat
  /** The rematch, once either player has asked for one. */
  rematchId?: string
  /** In seat order (seat 0 = player 0). */
  match: MatchState
}

export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no I, O, 0 or 1
export const CODE_LENGTH = 6

/** Join codes are typed by hand, so accept lower case, spaces and dashes. */
export function normaliseCode(s: string): string {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function isCode(s: string): boolean {
  return s.length === CODE_LENGTH && [...s].every((c) => CODE_CHARS.includes(c))
}

export function newOnlineMatch(id: string, length: number): MatchState {
  return { ...newMatch(length), id: `friend-${id}` }
}

const sameSteps = (a: { from: number; to: number }[], b: Step[]) =>
  a.length === b.length && a.every((s, i) => s.from === b[i].from && s.to === b[i].to)

/**
 * Apply one player's action, or throw an Error saying why it isn't allowed.
 * `dice` rolls two dice; the server passes a crypto-based roller.
 */
export function applyAction(m: MatchState, seat: Seat, a: OnlineAction, dice: () => Dice): MatchState {
  const g = m.game
  const myTurn = g.turn === seat
  switch (a.type) {
    case 'start':
      if (g.phase !== 'opening') throw new Error('The game has already started.')
      return openingRoll(m, dice)
    case 'roll':
      if (g.phase !== 'preRoll' || !myTurn) throw new Error("It's not your turn to roll.")
      return roll(m, dice())
    case 'double':
      if (!myTurn || !canDouble(m)) throw new Error("You can't double now.")
      return double(m)
    case 'take':
    case 'drop':
      if (g.phase !== 'doubled' || myTurn) throw new Error('There is no double to answer.')
      return a.type === 'take' ? take(m) : drop(m)
    case 'move': {
      if (g.phase !== 'moving' || !myTurn || !g.dice) throw new Error("It's not your turn to move.")
      if (!Array.isArray(a.steps)) throw new Error('That move is not legal.')
      const play = legalSequences(g.pos, seat, g.dice).find((p) => sameSteps(a.steps, p.steps))
      if (!play) throw new Error('That move is not legal.')
      return playMove(m, play)
    }
    case 'next':
      if (g.phase !== 'gameOver') throw new Error('The game is not over.')
      return nextGame(m)
    case 'abandon':
      if (g.phase === 'matchOver') throw new Error('The match is already over.')
      return abandonMatch(m)
    default:
      throw new Error('Unknown action.')
  }
}

// ---------- seeing the match from seat 1 ----------

const swap = <T,>(pair: [T, T]): [T, T] => [pair[1], pair[0]]
const flipPos = (p: Position): Position => [p[1], p[0]]
const flipCube = (c: Cube): Cube => ({ value: c.value, owner: c.owner === -1 ? -1 : other(c.owner) })

function flipEntry(e: LogEntry): LogEntry {
  return {
    ...e,
    player: other(e.player),
    position: flipPos(e.position),
    cube: flipCube(e.cube),
    score: swap(e.score),
    play: e.play && { steps: e.play.steps, position: flipPos(e.play.position) },
  }
}

function flipGame(g: GameState): GameState {
  return {
    ...g,
    pos: flipPos(g.pos),
    turn: other(g.turn),
    cube: flipCube(g.cube),
    openingDice: g.openingDice && swap(g.openingDice),
    result: g.result && { ...g.result, winner: other(g.result.winner) },
    log: g.log.map(flipEntry),
  }
}

/** The same match with the two players swapped. Flipping twice gives back the original. */
export function flipMatch(m: MatchState): MatchState {
  return {
    ...m,
    score: swap(m.score),
    game: flipGame(m.game),
    games: m.games.map(flipGame),
    winner: m.winner === undefined ? undefined : other(m.winner),
  }
}

/** The match from `seat`'s side: that player is always player 0. */
export function matchFor(m: MatchState, seat: Seat): MatchState {
  return seat === 0 ? m : flipMatch(m)
}

/** Does `seat` have something to do? Starting a game and going on to the next are open to both. */
export function needsAction(m: MatchState, seat: Seat): boolean {
  const g = m.game
  if (g.phase === 'opening' || g.phase === 'gameOver') return true
  if (g.phase === 'preRoll' || g.phase === 'moving') return g.turn === seat
  if (g.phase === 'doubled') return g.turn !== seat
  return false
}
