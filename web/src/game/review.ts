// Post-game review: ask gnubg about every decision in a finished game and label
// each one best / good / inaccuracy / mistake / blunder by how much equity it lost.
import { context, cubeFor, movesFor, type CubeEval, type EngineContext, type EngineMove } from '../engine'
import type { Cube, Dice, GameState, LogEntry } from './match'
import { other, positionKey, stepsToText, type Player, type Position, type Side } from './rules'

export type Label = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'

/** Equity-loss thresholds (normalised, gnubg-style): below each bound gets that label. */
export const THRESHOLDS: [Label, number][] = [
  ['best', 0.0005],
  ['good', 0.04],
  ['inaccuracy', 0.08],
  ['mistake', 0.16],
]

export function labelFor(loss: number): Label {
  for (const [label, bound] of THRESHOLDS) if (loss < bound) return label
  return 'blunder'
}

export interface Alternative {
  text: string
  equity: number
  loss: number
  position?: Position // checker plays only, absolute (indexed by player)
  /** gnubg's [win, win gammon, win backgammon, lose gammon, lose backgammon] for the mover. */
  probs?: number[] | null
}

export interface ReviewedDecision {
  /** Index into the game's log. */
  index: number
  player: Player
  /** 'move' = checker play, 'cube' = double or not, 'response' = take or pass. */
  kind: 'move' | 'cube' | 'response'
  /** Position before the decision. */
  position: Position
  dice?: Dice
  cube: Cube
  score: [number, number]
  played: string
  best: string
  loss: number
  /** 'forced' = only one legal play, nothing to judge. */
  label: Label | 'forced'
  playedPosition?: Position
  bestPosition?: Position
  /** Top choices, best first. */
  alternatives: Alternative[]
  /** Checker plays: outcome probabilities after the move played and the best move. */
  playedProbs?: number[] | null
  bestProbs?: number[] | null
  /** Cube decisions: the doubler's outcome probabilities, and gnubg's verdict text. */
  cubeProbs?: number[]
  cubeText?: string
}

export interface GameReview {
  game: number
  decisions: ReviewedDecision[]
  /** Per player: decisions judged, total equity lost, and a count per label. */
  summary: [PlayerSummary, PlayerSummary]
  /** Checked by the offline engine (no signal), so rougher; Monty checks it again later. */
  offline?: boolean
}

export interface PlayerSummary {
  decisions: number
  totalLoss: number
  counts: Record<Label, number>
}

/**
 * Performance rating, gnubg-style: average equity lost per unforced decision x 500.
 * Lower is better; world-class play is around 5.
 */
export function performanceRating(s: Pick<PlayerSummary, 'decisions' | 'totalLoss'>): number {
  return s.decisions === 0 ? 0 : (500 * s.totalLoss) / s.decisions
}

/**
 * Accuracy from 0 to 100, chess.com-style: 100 means every decision matched gnubg.
 * It maps the performance rating onto a curve: PR 5 (world class) is about 88,
 * PR 10 about 78, PR 20 about 61, PR 35 about 42.
 */
export function accuracy(s: Pick<PlayerSummary, 'decisions' | 'totalLoss'>): number {
  return 100 * Math.exp(-performanceRating(s) / 40)
}

const RATINGS: [number, string][] = [
  [2.5, 'Supernatural'],
  [5, 'World class'],
  [7.5, 'Expert'],
  [12.5, 'Advanced'],
  [17.5, 'Intermediate'],
  [22.5, 'Casual player'],
  [30, 'Beginner'],
]

/** gnubg's names for performance-rating bands. */
export function ratingName(pr: number): string {
  for (const [bound, name] of RATINGS) if (pr < bound) return name
  return 'Awful!'
}

/** Add several games' summaries together (for a match). */
export function combineSummaries(list: PlayerSummary[]): PlayerSummary {
  const out = emptySummary()
  for (const s of list) {
    out.decisions += s.decisions
    out.totalLoss += s.totalLoss
    for (const k of Object.keys(out.counts) as Label[]) out.counts[k] += s.counts[k]
  }
  return out
}

/** The two engine calls the review needs; swapped out in tests. */
export interface ReviewEngine {
  moves(ctx: EngineContext, dice: Dice): Promise<EngineMove[]>
  cube(ctx: EngineContext): Promise<CubeEval>
}

export const gnubgEngine: ReviewEngine = {
  moves: (ctx, dice) => movesFor(ctx, dice, 2),
  cube: (ctx) => cubeFor(ctx, 2),
}

/** Engine boards are [opponent, player on roll]; turn one back into a Position. */
function absolute(board: [Side, Side], p: Player): Position {
  const pos: Position = [[], []]
  pos[p] = board[1]
  pos[other(p)] = board[0]
  return pos
}

const ctxFor = (e: LogEntry, length: number, p: Player) => context(e.position, e.cube, e.score, length, e.crawford, p)

async function reviewMove(e: LogEntry, index: number, length: number, engine: ReviewEngine): Promise<ReviewedDecision | null> {
  if (!e.play || !e.dice || e.play.steps.length === 0) return null
  const base = { index, player: e.player, kind: 'move' as const, position: e.position, dice: e.dice, cube: e.cube, score: e.score }
  const ranked = await engine.moves(ctxFor(e, length, e.player), e.dice)
  const playedKey = positionKey(e.play.position)
  const alternatives: Alternative[] = ranked.map((m) => ({
    text: m.move,
    equity: m.equity,
    loss: Math.max(0, -m.eqdiff),
    position: absolute(m.board, e.player),
    probs: m.probs,
  }))
  const played = alternatives.find((a) => positionKey(a.position!) === playedKey)
  const best = alternatives[0]
  if (ranked.length <= 1 || !played || !best) {
    const text = played?.text ?? stepsToText(e.play.steps)
    return { ...base, played: text, best: text, loss: 0, label: 'forced', playedPosition: e.play.position, bestPosition: e.play.position, alternatives }
  }
  return {
    ...base,
    played: played.text,
    best: best.text,
    loss: played.loss,
    label: labelFor(played.loss),
    playedPosition: e.play.position,
    bestPosition: best.position,
    playedProbs: played.probs,
    bestProbs: best.probs,
    // top five, plus the move played if it ranked lower
    alternatives: [...alternatives.slice(0, 5), ...(alternatives.indexOf(played) >= 5 ? [played] : [])],
  }
}

/** Cube decision by the player on roll: double, or roll without doubling. */
async function reviewCube(e: LogEntry, index: number, length: number, engine: ReviewEngine): Promise<ReviewedDecision> {
  const c = await engine.cube(ctxFor(e, length, e.player))
  const doubled = e.action === 'double'
  const doubleEq = Math.min(c.doubleTake, c.doubleDrop)
  const bestEq = Math.max(c.noDouble, doubleEq)
  const shouldDouble = doubleEq > c.noDouble
  const loss = Math.max(0, bestEq - (doubled ? doubleEq : c.noDouble))
  const doubleText = e.cube.owner === -1 ? 'Double' : 'Redouble'
  const noText = e.cube.owner === -1 ? 'No double' : 'No redouble'
  return {
    index,
    player: e.player,
    kind: 'cube',
    position: e.position,
    cube: e.cube,
    score: e.score,
    played: doubled ? doubleText : noText,
    best: shouldDouble ? doubleText : noText,
    loss,
    label: labelFor(loss),
    cubeProbs: c.probs,
    cubeText: c.text,
    alternatives: [
      { text: noText, equity: c.noDouble, loss: bestEq - c.noDouble },
      { text: `${doubleText}, take`, equity: c.doubleTake, loss: Math.max(0, bestEq - c.doubleTake) },
      { text: `${doubleText}, pass`, equity: c.doubleDrop, loss: Math.max(0, bestEq - c.doubleDrop) },
    ],
  }
}

/** Take or pass by the player who was doubled. Equities are from the doubler's side. */
async function reviewResponse(e: LogEntry, index: number, length: number, engine: ReviewEngine): Promise<ReviewedDecision> {
  const doubler = other(e.player)
  const c = await engine.cube(ctxFor(e, length, doubler))
  const took = e.action === 'take'
  const bestForDoubler = Math.min(c.doubleTake, c.doubleDrop)
  const loss = Math.max(0, (took ? c.doubleTake : c.doubleDrop) - bestForDoubler)
  return {
    index,
    player: e.player,
    kind: 'response',
    position: e.position,
    cube: e.cube,
    score: e.score,
    played: took ? 'Take' : 'Pass',
    best: c.doubleTake <= c.doubleDrop ? 'Take' : 'Pass',
    loss,
    label: labelFor(loss),
    cubeProbs: c.probs,
    cubeText: c.text,
    alternatives: [
      // shown from the responder's side: higher is better for them
      { text: 'Take', equity: -c.doubleTake, loss: c.doubleTake - bestForDoubler },
      { text: 'Pass', equity: -c.doubleDrop, loss: c.doubleDrop - bestForDoubler },
    ],
  }
}

export function emptySummary(): PlayerSummary {
  return { decisions: 0, totalLoss: 0, counts: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 } }
}

/** Number of decisions `reviewGame` will ask the engine about. */
export function decisionCount(game: GameState): number {
  return game.log.filter(isDecision).length
}

function isDecision(e: LogEntry): boolean {
  if (e.action === 'move') return !!e.play && e.play.steps.length > 0
  if (e.action === 'roll') return !!e.couldDouble
  return true // double, take, drop
}

/** Review every decision in `game`, one engine call at a time. */
export async function reviewGame(
  game: GameState,
  matchLength: number,
  engine: ReviewEngine = gnubgEngine,
  onProgress?: (done: number, total: number) => void,
): Promise<GameReview> {
  const total = decisionCount(game)
  const decisions: ReviewedDecision[] = []
  let offline = false
  const inner = engine
  engine = {
    moves: async (ctx, dice) => {
      const r = await inner.moves(ctx, dice)
      if (r.some((m) => m.offline)) offline = true
      return r
    },
    cube: async (ctx) => {
      const r = await inner.cube(ctx)
      if (r.offline) offline = true
      return r
    },
  }
  let done = 0
  for (let i = 0; i < game.log.length; i++) {
    const e = game.log[i]
    if (!isDecision(e)) continue
    const d =
      e.action === 'move'
        ? await reviewMove(e, i, matchLength, engine)
        : e.action === 'take' || e.action === 'drop'
          ? await reviewResponse(e, i, matchLength, engine)
          : await reviewCube(e, i, matchLength, engine)
    onProgress?.(++done, total)
    if (d) decisions.push(d)
  }
  const summary: [PlayerSummary, PlayerSummary] = [emptySummary(), emptySummary()]
  for (const d of decisions) {
    if (d.label === 'forced') continue
    const s = summary[d.player]
    s.decisions++
    s.totalLoss += d.loss
    s.counts[d.label]++
  }
  return { game: game.number, decisions, summary, ...(offline ? { offline: true } : {}) }
}
