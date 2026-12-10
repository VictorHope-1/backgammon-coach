// Backgammon rules. Each player's checkers are stored from that player's own
// point of view, the same layout GNU Backgammon uses:
//   side[0..23] = the player's own points 1..24 (they move from 24 down to 1)
//   side[24]    = checkers on the bar
// A player's point t is the opponent's point 25 - t (opponent index 24 - t).

export type Side = number[] // length 25
export type Position = [Side, Side] // indexed by player (0 = human, 1 = bot)
export type Player = 0 | 1

/** One checker moved: from 1..24 or 25 (bar), to 1..24 or 0 (borne off). */
export interface Step {
  from: number
  to: number
  die: number
  hit: boolean
}

export interface Play {
  steps: Step[]
  position: Position
}

export const BAR = 25
export const OFF = 0

export function initialSide(): Side {
  const s = new Array(25).fill(0)
  s[23] = 2 // 24-point
  s[12] = 5 // 13-point (mid-point)
  s[7] = 3 // 8-point
  s[5] = 5 // 6-point
  return s
}

export function initialPosition(): Position {
  return [initialSide(), initialSide()]
}

export const other = (p: Player): Player => (p === 0 ? 1 : 0)

export function clonePos(pos: Position): Position {
  return [pos[0].slice(), pos[1].slice()]
}

export function checkersLeft(side: Side): number {
  return side.reduce((a, b) => a + b, 0)
}

export function borneOff(side: Side): number {
  return 15 - checkersLeft(side)
}

function allHome(side: Side): boolean {
  for (let i = 6; i < 25; i++) if (side[i] > 0) return false
  return true
}

/** Can `p` move one checker `from` with `die`? Returns the destination or null. */
export function stepTarget(pos: Position, p: Player, from: number, die: number): number | null {
  const me = pos[p]
  const opp = pos[other(p)]
  if (me[24] > 0 && from !== BAR) return null
  const idx = from === BAR ? 24 : from - 1
  if (me[idx] <= 0) return null
  const start = from === BAR ? 25 : from
  const to = start - die
  if (to >= 1) {
    if (opp[24 - to] >= 2) return null
    return to
  }
  // bearing off
  if (from === BAR || !allHome(me)) return null
  if (to === 0) return OFF
  // overshoot: only allowed from the highest occupied point
  for (let i = from; i < 6; i++) if (me[i] > 0) return null
  return OFF
}

export function applyStep(pos: Position, p: Player, from: number, to: number): { pos: Position; hit: boolean } {
  const next = clonePos(pos)
  const me = next[p]
  const opp = next[other(p)]
  me[from === BAR ? 24 : from - 1]--
  let hit = false
  if (to !== OFF) {
    me[to - 1]++
    const oi = 24 - to
    if (opp[oi] === 1) {
      opp[oi] = 0
      opp[24]++
      hit = true
    }
  }
  return { pos: next, hit }
}

function sources(pos: Position, p: Player): number[] {
  const me = pos[p]
  if (me[24] > 0) return [BAR]
  const out: number[] = []
  for (let i = 23; i >= 0; i--) if (me[i] > 0) out.push(i + 1)
  return out
}

export function diceList(dice: [number, number]): number[][] {
  const [a, b] = dice
  if (a === b) return [[a, a, a, a]]
  return [
    [a, b],
    [b, a],
  ]
}

/**
 * Every legal way to play the roll, as ordered step sequences (orderings that
 * reach the same position are all kept, so the UI can accept any order).
 * Enforces: use as many dice as possible; if only one die can be used, use the
 * larger one when possible.
 */
export function legalSequences(pos: Position, p: Player, dice: [number, number]): Play[] {
  const results: Play[] = []
  let maxLen = 0
  const walk = (cur: Position, remaining: number[], steps: Step[]) => {
    let moved = false
    if (remaining.length > 0) {
      const die = remaining[0]
      const tried = new Set<number>()
      for (const from of sources(cur, p)) {
        if (tried.has(from)) continue
        tried.add(from)
        const to = stepTarget(cur, p, from, die)
        if (to === null) continue
        moved = true
        const { pos: np, hit } = applyStep(cur, p, from, to)
        walk(np, remaining.slice(1), [...steps, { from, to, die, hit }])
      }
    }
    if (!moved) {
      if (steps.length > maxLen) maxLen = steps.length
      results.push({ steps, position: cur })
    }
  }
  for (const order of diceList(dice)) walk(pos, order, [])

  let plays = results.filter((r) => r.steps.length === maxLen)
  if (maxLen === 1 && dice[0] !== dice[1]) {
    const big = Math.max(dice[0], dice[1])
    const withBig = plays.filter((r) => r.steps[0].die === big)
    if (withBig.length > 0) plays = withBig
  }
  if (maxLen === 0) return [{ steps: [], position: clonePos(pos) }]
  // drop exact duplicate step sequences (same from/to in same order)
  const seen = new Set<string>()
  return plays.filter((r) => {
    const k = r.steps.map((s) => `${s.from}/${s.to}`).join(' ')
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

export function positionKey(pos: Position): string {
  return pos[0].join(',') + '|' + pos[1].join(',')
}

/** Distinct resulting positions, one Play each. */
export function legalPlays(pos: Position, p: Player, dice: [number, number]): Play[] {
  const seen = new Map<string, Play>()
  for (const s of legalSequences(pos, p, dice)) {
    const k = positionKey(s.position)
    if (!seen.has(k)) seen.set(k, s)
  }
  return [...seen.values()]
}

/** 1 = single, 2 = gammon, 3 = backgammon, 0 = game not over. */
export function winKind(pos: Position, winner: Player): 0 | 1 | 2 | 3 {
  if (checkersLeft(pos[winner]) > 0) return 0
  const loser = pos[other(winner)]
  if (borneOff(loser) > 0) return 1
  // loser's points 19..24 are the winner's home board
  for (let i = 18; i < 25; i++) if (loser[i] > 0) return 3
  return 2
}

export function pipCount(side: Side): number {
  let n = 0
  for (let i = 0; i < 24; i++) n += side[i] * (i + 1)
  return n + side[24] * 25
}

/** gnubg-style move text, e.g. "13/7* 8/7" or "bar/22 6/off". */
export function stepsToText(steps: Step[]): string {
  if (steps.length === 0) return 'no move'
  const pt = (n: number) => (n === BAR ? 'bar' : n === OFF ? 'off' : String(n))
  return steps.map((s) => `${pt(s.from)}/${pt(s.to)}${s.hit ? '*' : ''}`).join(' ')
}
