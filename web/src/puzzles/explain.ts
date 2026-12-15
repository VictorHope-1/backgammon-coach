// Plain-English answers for puzzles. Checker plays reuse the game-review notes
// (hits, points, primes, shots, bear-off, gnubg's chances); cube puzzles explain
// gnubg's verdict from the equities and winning chances.
import { explainMove } from '../game/explain'
import type { ReviewedDecision } from '../game/review'
import type { Position } from '../game/rules'
import type { CubePuzzle, MovePuzzle, PuzzleMove } from './library'

const pct = (x: number) => (x > 0.995 ? 'over 99%' : x < 0.005 && x > 0 ? 'under 1%' : `${Math.round(x * 100)}%`)
const eq = (x: number) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(3)

/** Why gnubg's best move beats `other` (a stored alternative, or a position you played). */
export function explainChecker(p: MovePuzzle, other: PuzzleMove | { position: Position; text: string }, otherName: string): string[] {
  const best = p.moves[0]
  const alt = 'equity' in other ? other : undefined
  const loss = alt ? alt.loss : (p.moves.at(-1)?.loss ?? 0.1)
  const d: ReviewedDecision = {
    index: 0,
    player: 0,
    kind: 'move',
    position: p.position,
    dice: p.dice,
    cube: p.cube,
    score: p.match.score,
    played: other.text,
    best: best.text,
    loss,
    label: 'mistake',
    playedPosition: other.position,
    bestPosition: best.position,
    alternatives: [],
    playedProbs: alt?.probs ?? null,
    bestProbs: best.probs,
  }
  return explainMove(d, otherName)
}

/** Notes for a double / no double puzzle, from your side (you are the doubler). */
export function explainCubePuzzle(p: CubePuzzle): string[] {
  const { noDouble: nd, doubleTake: dt, doublePass: dp } = p.eval
  const [win, gammon, , loseGammon] = p.doublerProbs
  const re = p.cube.owner !== -1 ? 'redouble' : 'double'
  const notes: string[] = []
  notes.push(
    `You win about ${pct(win)} of games from here${gammon >= 0.03 ? `, ${pct(gammon)} with a gammon` : ''}${loseGammon >= 0.03 ? `, and lose ${pct(loseGammon)} as gammons` : ''}.`,
  )
  const v = p.verdict.toLowerCase()
  if (v.startsWith('too good')) {
    notes.push(
      `It's too good to ${re}: playing on is worth ${eq(nd)} per cube, more than the 1 point you'd get when the opponent passes. Your gammon chances make playing on better than cashing the game.`,
    )
  } else if (p.answer === 'double' && dp <= dt) {
    notes.push(`The opponent should pass, so a ${re} wins 1 point now, which beats the ${eq(nd)} you'd expect by playing on without doubling.`)
  } else if (p.answer === 'double') {
    notes.push(
      `It's a ${re} and a take: after a take you're playing for twice the stakes from a strong position (${eq(dt)} per cube) compared with ${eq(nd)} if you hold the cube.`,
    )
  } else {
    notes.push(
      `Not strong enough to ${re}: keeping the cube is worth ${eq(nd)}, but a ${re} would be worth only ${eq(Math.min(dt, dp))}. Giving the opponent the cube costs more than the extra stakes gain.`,
    )
    if (dt < dp && win > 0.6) notes.push(`Wait until your position could jump past the opponent's take point, so you don't lose your market.`)
  }
  return notes
}

/** Notes for a take / pass puzzle, from your side (you were doubled). */
export function explainTakePuzzle(p: CubePuzzle): string[] {
  const { doubleTake: dt } = p.eval
  const [win, gammon, backgammon, loseGammon] = p.doublerProbs
  const yours = 1 - win
  const notes: string[] = []
  notes.push(
    `You win about ${pct(yours)} of games here${loseGammon >= 0.03 ? ` (${pct(loseGammon)} with a gammon)` : ''}, and the doubler wins ${pct(gammon)} as gammons${backgammon >= 0.02 ? ` (${pct(backgammon)} backgammons)` : ''}.`,
  )
  const takeCost = dt // per cube unit, from the doubler's side; passing costs exactly 1
  if (p.answer === 'take') {
    notes.push(`Taking loses about ${takeCost.toFixed(3)} per cube on average, less than the 1 point you give up by passing, so it's a take.`)
    if (yours < 0.25) notes.push(`That's under 25% to win, but owning the cube (you can redouble later) and your gammon chances make up the difference.`)
  } else {
    notes.push(`Taking would cost about ${takeCost.toFixed(3)} per cube on average, more than the 1 point you lose by passing, so pass.`)
    if (gammon >= 0.15) notes.push(`The doubler's gammon chances are what make this a pass: each gammon would cost you 4 points after taking.`)
  }
  return notes
}
