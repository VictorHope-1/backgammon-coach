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
  notes.push(`From here you win about ${pct(win)} of games.`)
  if (gammon >= 0.03 && loseGammon >= 0.03) notes.push(`You win a gammon ${pct(gammon)} of the time and lose one ${pct(loseGammon)} of the time.`)
  else if (gammon >= 0.03) notes.push(`You win a gammon ${pct(gammon)} of the time.`)
  else if (loseGammon >= 0.03) notes.push(`You lose a gammon ${pct(loseGammon)} of the time.`)
  const v = p.verdict.toLowerCase()
  if (v.startsWith('too good')) {
    notes.push(
      `It's too good to ${re}. Playing on is worth ${eq(nd)} per cube, which is more than the 1 point you'd cash when they pass. That's down to your gammon chances.`,
    )
  } else if (p.answer === 'double' && dp <= dt) {
    notes.push(`They should pass, so a ${re} wins 1 point right now. Playing on without doubling is only worth ${eq(nd)}.`)
  } else if (p.answer === 'double') {
    notes.push(
      `It's a ${re} and a take. Once they take, you're playing for twice the stakes from a strong spot (${eq(dt)} per cube), against ${eq(nd)} if you hang on to the cube.`,
    )
  } else {
    notes.push(
      `Not good enough to ${re} yet. Keeping the cube is worth ${eq(nd)}, and a ${re} would only be worth ${eq(Math.min(dt, dp))}. Handing over the cube costs you more than the higher stakes gain.`,
    )
    if (dt < dp && win > 0.6) notes.push(`Double as soon as a good roll could take you past their take point, so you don't lose your market.`)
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
    `From here you win about ${pct(yours)} of games${loseGammon >= 0.03 ? ` and win a gammon ${pct(loseGammon)} of the time` : ''}. The doubler wins a gammon ${pct(gammon)} of the time${backgammon >= 0.02 ? `, and a backgammon ${pct(backgammon)}` : ''}.`,
  )
  const takeCost = dt // per cube unit, from the doubler's side; passing costs exactly 1
  if (p.answer === 'take') {
    notes.push(`Taking costs you about ${takeCost.toFixed(3)} per cube on average. Passing costs a full point, so take.`)
    if (yours < 0.25) notes.push(`You win less than 25% of the time, but owning the cube (you can redouble later) and your own gammon chances make up for it.`)
  } else {
    notes.push(`Taking would cost you about ${takeCost.toFixed(3)} per cube on average. Passing only costs 1 point, so pass.`)
    if (gammon >= 0.15) notes.push(`It's their gammon chances that make this a pass. Once you've taken, every gammon costs you 4 points.`)
  }

  return notes
}
