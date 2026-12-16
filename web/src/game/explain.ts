// Plain-English coaching notes: why gnubg's choice beats the one played.
// Checker plays compare simple features of the two resulting positions (hits,
// blots and shots, points made, primes, anchors, bearing off) plus gnubg's
// winning and gammon chances. Cube decisions explain gnubg's verdict from the
// winning chances. These are heuristics to point at the main idea; gnubg's
// equity numbers remain the actual verdict.
import type { ReviewedDecision } from './review'
import { borneOff, legalSequences, other, type Player, type Position } from './rules'

const ALL_ROLLS: [number, number][] = []
for (let a = 1; a <= 6; a++) for (let b = a; b <= 6; b++) ALL_ROLLS.push([a, b])

/** How many of the 36 rolls let `p`'s opponent hit at least one of p's checkers. */
export function shotsAgainst(pos: Position, p: Player): number {
  const opp = other(p)
  if (blots(pos, p).length === 0) return 0
  let n = 0
  for (const [a, b] of ALL_ROLLS) {
    const hits = legalSequences(pos, opp, [a, b]).some((s) => s.steps.some((st) => st.hit))
    if (hits) n += a === b ? 1 : 2
  }
  return n
}

/** p's single checkers on points 1..24 (p's own numbering), ignoring ones that can't be hit any more. */
export function blots(pos: Position, p: Player): number[] {
  const opp = pos[other(p)]
  const out: number[] = []
  for (let pt = 1; pt <= 24; pt++) if (pos[p][pt - 1] === 1 && isExposed(pt, opp)) out.push(pt)
  return out
}

function isExposed(pt: number, opp: number[]): boolean {
  // an opponent checker that still has to pass p's point pt: opponent point 25 - pt or higher, or bar
  if (opp[24] > 0) return true
  for (let i = 25 - pt; i < 24; i++) if (opp[i] > 0) return true
  return false
}

/** Points (p's numbering, 1..24) holding two or more of p's checkers. */
export function madePoints(pos: Position, p: Player): Set<number> {
  const s = new Set<number>()
  for (let i = 0; i < 24; i++) if (pos[p][i] >= 2) s.add(i + 1)
  return s
}

/** Longest run of consecutive made points. */
export function primeLength(pos: Position, p: Player): number {
  let best = 0
  let run = 0
  for (let pt = 1; pt <= 24; pt++) {
    run = pos[p][pt - 1] >= 2 ? run + 1 : 0
    best = Math.max(best, run)
  }
  return best
}

const pct = (x: number) => `${Math.round(x * 100)}%`
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
/** "From here you'd win" / "From here gnubg would win" */
const fromHere = (p: Player) => (p === 0 ? "From here you'd win" : 'From here Monty would win')
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function pointName(pt: number): string {
  if (pt === 7) return 'bar point'
  if (pt >= 19) return `${25 - pt}-point anchor in the opponent's home board`
  return `${pt}-point`
}

/** Short notes on why the best choice is better than the one played. Empty when nothing to say. */
export function explain(d: ReviewedDecision): string[] {
  if (d.label === 'forced' || d.label === 'best') return []
  if (d.kind === 'move') return explainMove(d)
  if (d.kind === 'cube') return explainCube(d)
  return explainResponse(d)
}

/** `otherName` names the move being compared with the best one (default: "yours"). */
export function explainMove(d: ReviewedDecision, otherName?: string): string[] {
  const { position: before, playedPosition: played, bestPosition: best, player: p } = d
  if (!played || !best) return []
  const opp = other(p)
  const notes: string[] = []
  const subject = () => (notes.length === 0 ? 'The best move' : 'It')
  const yours = otherName ?? (d.player === 0 ? 'yours' : 'the move played')

  // hitting
  const hitBest = best[opp][24] - before[opp][24]
  const hitPlayed = played[opp][24] - before[opp][24]
  if (hitBest > hitPlayed) {
    notes.push(`${subject()} hits ${hitBest === 1 ? 'a checker' : plural(hitBest, 'checker')}${hitPlayed > 0 ? `, where ${yours} only hit ${hitPlayed}` : ''}.`)
  } else if (hitPlayed > hitBest) {
    notes.push(`Hitting wasn't worth the risk here. The best move doesn't hit${hitBest > 0 ? ' as many' : ''}.`)
  }

  // new points made
  const before0 = madePoints(before, p)
  const madeBest = [...madePoints(best, p)].filter((x) => !before0.has(x))
  const madePlayed = new Set([...madePoints(played, p)].filter((x) => !before0.has(x)))
  const onlyBest = madeBest.filter((x) => !madePlayed.has(x)).sort((a, b) => valueOfPoint(b) - valueOfPoint(a))
  if (onlyBest.length > 0) notes.push(`${subject()} makes the ${pointName(onlyBest[0])}.`)

  // priming
  const primeBest = primeLength(best, p)
  const primePlayed = primeLength(played, p)
  if (primeBest >= 4 && primeBest > primePlayed) notes.push(`It builds a ${primeBest}-point prime, which their back checkers will struggle to get past.`)

  // safety
  const shotsBest = shotsAgainst(best, p)
  const shotsPlayed = shotsAgainst(played, p)
  if (shotsPlayed - shotsBest >= 4) {
    notes.push(
      shotsBest === 0
        ? `${subject()} leaves no shots. ${cap(yours)} gets hit with ${shotsPlayed} of 36 rolls.`
        : `${subject()} gets hit with ${shotsBest} of 36 rolls. ${cap(yours)} gets hit with ${shotsPlayed}.`,
    )
  } else if (shotsBest - shotsPlayed >= 8 && notes.length === 0) {
    notes.push(`${subject()} is riskier (${shotsBest} of 36 rolls hit it, against ${shotsPlayed}), but it's worth it.`)
  }

  // bearing off
  const offBest = borneOff(best[p]) - borneOff(before[p])
  const offPlayed = borneOff(played[p]) - borneOff(before[p])
  if (offBest > offPlayed) notes.push(`${subject()} bears off ${plural(offBest, 'checker')} instead of ${offPlayed}.`)

  // gnubg's numbers
  const bp = d.bestProbs
  const pp = d.playedProbs
  if (bp && pp) {
    const winGain = bp[0] - pp[0]
    const gammonGain = bp[1] - pp[1]
    const gammonRiskCut = pp[3] - bp[3]
    if (Math.abs(winGain) >= 0.01) {
      notes.push(`The best move wins ${pct(bp[0])} of games, against ${pct(pp[0])} for ${yours}.`)
    }
    if (gammonGain >= 0.03) notes.push(`It wins more gammons too (${pct(bp[1])} against ${pct(pp[1])}).`)
    else if (gammonRiskCut >= 0.03) notes.push(`It's also less likely to lose a gammon (${pct(bp[3])} against ${pct(pp[3])}).`)
  }

  if (notes.length === 0) notes.push(`There's no one obvious reason. Monty just rates the best move ${d.loss.toFixed(3)} higher in equity.`)
  return notes
}

/** Rough value of making a point, for picking which one to mention. */
function valueOfPoint(pt: number): number {
  const order = [5, 4, 7, 6, 3, 8, 20, 21, 2, 9, 18, 19, 1]
  const i = order.indexOf(pt)
  return i < 0 ? 0 : order.length - i
}

function cubeOdds(d: ReviewedDecision) {
  const pr = d.cubeProbs ?? []
  return { win: pr[0] ?? 0, gammon: pr[1] ?? 0, loseGammon: pr[3] ?? 0 }
}

function explainCube(d: ReviewedDecision): string[] {
  const { win, gammon } = cubeOdds(d)
  const notes = [`${fromHere(d.player)} about ${pct(win)} of games${gammon >= 0.05 ? `, and win a gammon ${pct(gammon)} of the time` : ''}.`]
  const verdict = (d.cubeText ?? '').toLowerCase()
  const doubledText = /double/i.test(d.played) && !/^no /i.test(d.played)
  if (verdict.includes('too good')) {
    notes.push(`That's too good to double. The other side would just pass, and playing on wins more through gammons.`)
  } else if (verdict.includes('pass') || verdict.includes('drop')) {
    notes.push(`That's a double and a pass, so doubling now cashes the game.`)
  } else if (verdict.startsWith('double') || verdict.startsWith('redouble')) {
    notes.push(`That's a double, but the other side still has a take.`)
  } else if (doubledText) {
    notes.push(`That's not enough to double yet. Doubling too early hands over the cube cheaply.`)
  } else {
    notes.push(`Monty calls it "${d.cubeText}".`)
  }
  return notes
}

function explainResponse(d: ReviewedDecision): string[] {
  const { win, gammon } = cubeOdds(d)
  // cubeProbs are from the doubler's side; the responder wins the rest
  const mine = 1 - win
  const notes = [`${fromHere(d.player)} about ${pct(mine)} of games, and the doubler wins a gammon ${pct(gammon)} of the time.`]
  if (d.best === 'Take') notes.push(`That's enough to take. Passing loses the cube value for sure, which costs more.`)

  else notes.push(`That's not enough to take. Passing loses less than playing on for double the stakes.`)
  return notes
}
