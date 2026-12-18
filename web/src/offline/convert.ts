// Turning the app's boards into wildbg's and back, and wildbg's answers into the
// same shapes the server engine returns (src/engine.ts), so nothing else has to know
// which engine answered.
//
// App board (engine context): [opponent, me], each 25 numbers: index 0..23 is that
// player's own point 1..24, index 24 their bar. The player on roll is "me".
// wildbg: 26 numbers from the mover's side: index 1..24 are the mover's points,
// positive for the mover's checkers ("x"), negative for the opponent's ("o");
// index 25 is the mover's bar and index 0 the opponent's.
import type { CubeEval, EngineMove } from '../engine'
import type { Side } from '../game/rules'

export function toPips(board: [Side, Side]): number[] {
  const [opp, me] = board
  const pips = new Array(26).fill(0)
  for (let i = 0; i < 24; i++) pips[i + 1] += me[i]
  pips[25] = me[24]
  for (let j = 0; j < 24; j++) pips[24 - j] -= opp[j]
  pips[0] = opp[24] ? -opp[24] : 0
  return pips
}

export function fromPips(pips: ArrayLike<number>): [Side, Side] {
  const me: Side = new Array(25).fill(0)
  const opp: Side = new Array(25).fill(0)
  for (let i = 0; i < 24; i++) me[i] = Math.max(0, pips[i + 1])
  me[24] = Math.max(0, pips[25])
  for (let j = 0; j < 24; j++) opp[j] = Math.max(0, -pips[24 - j])
  opp[24] = Math.max(0, -pips[0])
  return [opp, me]
}

export interface WildbgProbs {
  win: number
  win_gammon: number
  win_backgammon: number
  lose_gammon: number
  lose_backgammon: number
}
export interface WildbgMove {
  play: { from: number; to: number }[]
  position: number[]
  equity: number
  score: number
  probabilities: WildbgProbs
}
export interface WildbgCube {
  should_double: boolean
  should_take: boolean
  equity_cubeless: number
  equity_no_double: number
  equity_double_take: number
}

const probsOf = (p: WildbgProbs) => [p.win, p.win_gammon, p.win_backgammon, p.lose_gammon, p.lose_backgammon]

/** "13/10 10/9*", in the same style as the app's own move text. */
export function moveText(start: number[], play: { from: number; to: number }[]): string {
  if (play.length === 0) return 'no move'
  const pips = [...start]
  const pt = (n: number) => (n === 25 ? 'bar' : n <= 0 ? 'off' : String(n))
  return play
    .map(({ from, to }) => {
      const hit = to > 0 && pips[to] === -1
      pips[from]--
      if (to > 0) {
        if (hit) pips[to] = 0
        pips[to]++
      }
      return `${pt(from)}/${pt(to)}${hit ? '*' : ''}`
    })
    .join(' ')
}

/** wildbg's ranking, best first, as the server engine's moves. */
export function toEngineMoves(start: number[], moves: WildbgMove[], onePointer: boolean): EngineMove[] {
  const ranked = [...moves].sort((a, b) => b.score - a.score)
  const best = ranked[0]
  return ranked.map((m) => {
    // in a 1-point match only winning counts: show it on the same scale as gnubg's
    // match equity (-1..1) rather than as a chance
    const equity = onePointer ? 2 * m.score - 1 : m.equity
    const bestEq = onePointer ? 2 * best.score - 1 : best.equity
    return {
      move: moveText(start, m.play),
      equity,
      eqdiff: equity - bestEq,
      probs: probsOf(m.probabilities),
      board: fromPips(m.position),
      offline: true,
    }
  })
}

/** wildbg's money-game cube advice, as the server engine's cube evaluation. */
export function toCubeEval(c: WildbgCube, probs: WildbgProbs): CubeEval {
  const noDouble = c.equity_no_double
  const doubleTake = c.equity_double_take
  const doubleDrop = 1
  const doubleEq = Math.min(doubleTake, doubleDrop)
  const optimal = Math.max(noDouble, doubleEq)
  const text = c.should_double
    ? c.should_take
      ? 'Double, take'
      : 'Double, pass'
    : doubleTake > doubleDrop && noDouble > doubleDrop
      ? 'Too good to double, pass'
      : c.should_take
        ? 'No double, take'
        : 'No double, pass'
  return {
    optimal,
    noDouble,
    doubleTake,
    doubleDrop,
    recommendation: c.should_double ? 1 : 0,
    text,
    probs: probsOf(probs),
    cubelessEquity: c.equity_cubeless,
    offline: true,
  }
}
