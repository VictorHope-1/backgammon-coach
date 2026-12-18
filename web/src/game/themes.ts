// What a position is about: the same themes the puzzle library uses (tools/puzzles/build.py),
// worked out for decisions in your own games, so the coaching report can say which
// kinds of position cost you most.
import type { ReviewedDecision } from './review'
import { other, type Side } from './rules'

function furthest(side: Side): number {
  if (side[24]) return 25
  for (let i = 23; i >= 0; i--) if (side[i]) return i + 1
  return 0
}

const contact = (opp: Side, me: Side) => furthest(me) + furthest(opp) > 25
const made = (side: Side) => new Set(side.slice(0, 24).flatMap((n, i) => (n >= 2 ? [i + 1] : [])))
function prime(side: Side): number {
  let best = 0
  let run = 0
  for (let i = 0; i < 24; i++) {
    run = side[i] >= 2 ? run + 1 : 0
    best = Math.max(best, run)
  }
  return best
}

/** Themes of a checker play, judged on Monty's best move. `moveNo` counts the mover's own moves from 1. */
export function checkerThemes(d: ReviewedDecision, moveNo: number): string[] {
  const me = d.position[d.player]
  const opp = d.position[other(d.player)]
  const after = d.bestPosition ?? d.playedPosition ?? d.position
  const me2 = after[d.player]
  const opp2 = after[other(d.player)]
  const th: string[] = []
  const hits = opp2[24] - opp[24]
  if (moveNo <= 4) th.push('opening')
  if (!contact(opp, me)) th.push(furthest(me) <= 6 ? 'bearoff' : 'race')
  else {
    if (furthest(me) <= 6) th.push('contactbearoff')
    if (me[24]) th.push('entering')
    const homeMade = [...made(me2)].filter((p) => p <= 6).length
    if (hits >= 2 || (hits && homeMade >= 3)) th.push('blitz')
    else if (hits) th.push('hitting')
    if (prime(me2) >= 4 && prime(me2) > prime(me)) th.push('priming')
    const before = made(me)
    const fresh = [...made(me2)].filter((p) => !before.has(p))
    if (fresh.length && !th.includes('priming')) th.push(Math.max(...fresh) >= 19 ? 'anchor' : 'pointmaking')
    if ([...before].filter((p) => p >= 19).length >= 2) th.push('backgame')
    const back = (s: Side) => s.slice(18, 24).reduce((a, b) => a + b, 0)
    if (back(me2) < back(me) && !hits && !th.includes('anchor')) th.push('escaping')
    if (th.length === 0 || (th.length === 1 && th[0] === 'opening')) th.push('positional')
  }
  return th
}

/** Is there still contact in this decision's position? */
export function hasContact(d: ReviewedDecision): boolean {
  return contact(d.position[other(d.player)], d.position[d.player])
}
