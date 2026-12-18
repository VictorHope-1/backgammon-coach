// Match and game flow: opening roll, doubling cube, Crawford rule, scoring.
import type { BotLevel } from '../levels'
import { initialPosition, legalPlays, other, winKind, type Play, type Player, type Position } from './rules.ts'

export type Dice = [number, number]
export type CubeOwner = -1 | 0 | 1 // -1 = centred

export interface Cube {
  value: number
  owner: CubeOwner
}

export type Phase = 'opening' | 'preRoll' | 'doubled' | 'moving' | 'gameOver' | 'matchOver'

export interface GameResult {
  winner: Player
  points: number
  kind: 1 | 2 | 3
  dropped: boolean
}

/** One decision in the game, kept for the post-game review. */
export interface LogEntry {
  player: Player
  action: 'roll' | 'double' | 'take' | 'drop' | 'move'
  position: Position // before the action
  cube: Cube
  score: [number, number]
  crawford: boolean
  dice?: Dice
  play?: Play
  /** For 'roll': the player could have doubled instead. */
  couldDouble?: boolean
}

export interface GameState {
  number: number
  pos: Position
  turn: Player
  phase: Phase
  dice: Dice | null
  cube: Cube
  crawford: boolean
  openingDice?: Dice
  result?: GameResult
  log: LogEntry[]
  /** How many times the player asked Monty for a hint during this game. */
  hints?: number
}

export interface MatchState {
  /** Unique per match, for the saved history. */
  id?: string
  length: number
  score: [number, number]
  crawfordUsed: boolean
  game: GameState
  games: GameState[] // finished games
  winner?: Player
  /** The player stopped the match early; its games can still be reviewed. */
  abandoned?: boolean
  /** The learning path's practice game: gnubg hints are offered. */
  practice?: boolean
  /** Bot strength; missing on matches saved before levels existed (= expert). */
  level?: BotLevel
  /** Username of the friend this match is against; missing for matches against gnubg. */
  opponent?: string
  /** One of Monty's characters (personas.ts), when playing one instead of a level. */
  persona?: string
  /** Friend games with a clock: the player who ran out of time (and lost the match). */
  timedOut?: Player
}

const rollDie = () => 1 + Math.floor(Math.random() * 6)
export const rollDice = (): Dice => [rollDie(), rollDie()]

function newGame(number: number, crawford: boolean): GameState {
  return {
    number,
    pos: initialPosition(),
    turn: 0,
    phase: 'opening',
    dice: null,
    cube: { value: 1, owner: -1 },
    crawford,
    log: [],
  }
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

export function newMatch(length: number, level?: BotLevel, persona?: string): MatchState {
  return { id: newId(), length, level, ...(persona ? { persona } : {}), score: [0, 0], crawfordUsed: false, game: newGame(1, false), games: [] }
}

function withGame(m: MatchState, g: Partial<GameState>): MatchState {
  return { ...m, game: { ...m.game, ...g } }
}

function logEntry(m: MatchState, e: Omit<LogEntry, 'position' | 'cube' | 'score' | 'crawford'>): LogEntry {
  return { ...e, position: m.game.pos, cube: m.game.cube, score: m.score, crawford: m.game.crawford }
}

/** Each player rolls one die; the higher one moves first using both. Ties re-roll. */
export function openingRoll(m: MatchState, roll: () => Dice = rollDice): MatchState {
  let d = roll()
  while (d[0] === d[1]) d = roll()
  const turn: Player = d[0] > d[1] ? 0 : 1
  const g = withGame(m, { turn, dice: d, openingDice: d, phase: 'moving' })
  return { ...g, game: { ...g.game, log: [...g.game.log, logEntry(g, { player: turn, action: 'roll', dice: d, couldDouble: false })] } }
}

export function canDouble(m: MatchState): boolean {
  return m.game.phase === 'preRoll' && whyNoDouble(m) === null
}

/**
 * Why the player on turn can't double before rolling, or null if they can.
 * Only meaningful in the preRoll phase.
 */
export function whyNoDouble(m: MatchState): string | null {
  const g = m.game
  if (m.length === 1) return "There's no doubling in a 1-point match."
  if (g.crawford) return "No doubling in the Crawford game."
  if (g.cube.owner !== -1 && g.cube.owner !== g.turn) return 'Monty owns the cube, so only Monty can double.'
  // a cube that already covers the match is dead
  if (m.score[g.turn] + g.cube.value >= m.length) return "You'd win the match by winning this game, so the cube is dead."
  return null
}

export function roll(m: MatchState, dice: Dice = rollDice()): MatchState {
  if (m.game.phase !== 'preRoll') throw new Error('not time to roll')
  const entry = logEntry(m, { player: m.game.turn, action: 'roll', dice, couldDouble: canDouble(m) })
  return withGame(m, { dice, phase: 'moving', log: [...m.game.log, entry] })
}

export function double(m: MatchState): MatchState {
  if (!canDouble(m)) throw new Error('cannot double now')
  const entry = logEntry(m, { player: m.game.turn, action: 'double' })
  return withGame(m, { phase: 'doubled', log: [...m.game.log, entry] })
}

/** The player not on turn accepts; they now own the cube. */
export function take(m: MatchState): MatchState {
  if (m.game.phase !== 'doubled') throw new Error('no double to take')
  const taker = other(m.game.turn)
  const entry = logEntry(m, { player: taker, action: 'take' })
  return withGame(m, {
    phase: 'preRoll',
    cube: { value: m.game.cube.value * 2, owner: taker },
    log: [...m.game.log, entry],
  })
}

/** The player not on turn refuses and loses the current cube value. */
export function drop(m: MatchState): MatchState {
  if (m.game.phase !== 'doubled') throw new Error('no double to drop')
  const entry = logEntry(m, { player: other(m.game.turn), action: 'drop' })
  const m2 = withGame(m, { log: [...m.game.log, entry] })
  return endGame(m2, { winner: m.game.turn, points: m.game.cube.value, kind: 1, dropped: true })
}

export function currentPlays(m: MatchState): Play[] {
  const g = m.game
  if (g.phase !== 'moving' || !g.dice) return []
  return legalPlays(g.pos, g.turn, g.dice)
}

export function playMove(m: MatchState, play: Play): MatchState {
  const g = m.game
  if (g.phase !== 'moving' || !g.dice) throw new Error('not time to move')
  const entry = logEntry(m, { player: g.turn, action: 'move', dice: g.dice, play })
  const m2 = withGame(m, { pos: play.position, log: [...g.log, entry] })
  const kind = winKind(play.position, g.turn)
  if (kind > 0) {
    return endGame(m2, { winner: g.turn, points: g.cube.value * kind, kind: kind as 1 | 2 | 3, dropped: false })
  }
  return withGame(m2, { turn: other(g.turn), dice: null, phase: 'preRoll' })
}

function endGame(m: MatchState, result: GameResult): MatchState {
  const score: [number, number] = [...m.score]
  score[result.winner] = Math.min(m.length, score[result.winner] + result.points)
  const finished: GameState = { ...m.game, phase: 'gameOver', result, dice: null }
  const done = score[result.winner] >= m.length
  return {
    ...m,
    score,
    game: done ? { ...finished, phase: 'matchOver' } : finished,
    winner: done ? result.winner : undefined,
  }
}

/** Start the next game after a game ends, applying the Crawford rule. */
export function nextGame(m: MatchState): MatchState {
  if (m.game.phase !== 'gameOver') throw new Error('game not over')
  const atMatchPoint = m.score.some((s) => s === m.length - 1)
  const crawford = atMatchPoint && !m.crawfordUsed
  return {
    ...m,
    crawfordUsed: m.crawfordUsed || crawford,
    games: [...m.games, m.game],
    game: newGame(m.game.number + 1, crawford),
  }
}

/** Stop the match early. The current game ends where it stands but keeps its log for review. */
/** `loser` ran out of time: the match ends and the other player wins it. */
export function timeoutMatch(m: MatchState, loser: Player): MatchState {
  if (m.game.phase === 'matchOver') throw new Error('match already over')
  return { ...m, timedOut: loser, winner: other(loser), game: { ...m.game, phase: 'matchOver', dice: null } }
}

export function abandonMatch(m: MatchState): MatchState {
  if (m.game.phase === 'matchOver') throw new Error('match already over')
  return { ...m, abandoned: true, game: { ...m.game, phase: 'matchOver', dice: null } }
}
