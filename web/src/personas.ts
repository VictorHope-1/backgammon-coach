// Monty's characters: opponents with a style of their own, not just a strength. Each
// one plays from Monty's quick (0-ply) evaluation, then leans towards the kind of move
// it likes, and doubles, takes and passes by its own taste. The review still judges
// everything against Monty at full strength, so you can see where their style costs them.
import type { Position } from './game/rules'

export type PersonaId = 'cara' | 'rex' | 'bella' | 'ray'

export interface Persona {
  id: PersonaId
  name: string
  /** One line for the picker. */
  hint: string
  /** A little more, shown when picked. */
  about: string
  /** Random error added to each move's equity, like the levels (smaller = stronger). */
  noise: number
  /** Equity bonus per unit of each feature of the position after the move. */
  style: Partial<Record<StyleFeature, number>>
  /** Added to the equity of doubling when deciding whether to double (positive = doubles earlier). */
  doubleBias: number
  /** Added to the equity of taking when deciding take or pass (positive = takes more). */
  takeBias: number
}

/** Things a character can like or dislike in the position after a move, counted for the mover. */
export type StyleFeature =
  | 'blots' // your checkers standing alone where they can be hit
  | 'hits' // opponent checkers sent to the bar by the move
  | 'homePoints' // points made in your home board
  | 'anchors' // points held in the opponent's home board
  | 'backCheckers' // checkers still in the opponent's home board
  | 'racing' // pips ahead in the race

export const PERSONAS: Persona[] = [
  {
    id: 'cara',
    name: 'Careful Cara',
    hint: 'Plays safe and hates leaving shots',
    about: 'Cara hardly ever leaves a blot, even when she should. She doubles late and passes anything that looks risky.',
    noise: 0.015,
    style: { blots: -0.06, hits: -0.01, homePoints: 0.015 },
    doubleBias: -0.08,
    takeBias: -0.06,
  },
  {
    id: 'rex',
    name: 'Reckless Rex',
    hint: 'Hits everything and doubles early',
    about: "Rex attacks whenever he can, leaves blots all over the place, doubles at the first chance and takes nearly everything. Make him pay for it.",
    noise: 0.02,
    style: { hits: 0.07, blots: 0.02, homePoints: 0.02 },
    doubleBias: 0.12,
    takeBias: 0.1,
  },
  {
    id: 'bella',
    name: 'Back-game Bella',
    hint: 'Holds on deep in your board',
    about: "Bella loves anchors in your home board and keeps her back checkers there for as long as she can, waiting for a shot. She takes doubles a lot of players would pass.",
    noise: 0.015,
    style: { anchors: 0.06, backCheckers: 0.015, racing: -0.004 },
    doubleBias: -0.02,
    takeBias: 0.08,
  },
  {
    id: 'ray',
    name: 'Racing Ray',
    hint: 'Runs for home at every chance',
    about: 'Ray wants to get his back checkers out and turn the game into a race. He avoids fights and doubles as soon as he leads the race.',
    noise: 0.015,
    style: { backCheckers: -0.03, anchors: -0.02, racing: 0.006, hits: -0.015 },
    doubleBias: 0.05,
    takeBias: 0,
  },
]

export function personaInfo(id: string | undefined): Persona | undefined {
  return PERSONAS.find((p) => p.id === id)
}

/** Count `feature` for player `me` in `pos` (after a move), given the position before it. */
export function styleFeature(feature: StyleFeature, before: Position, after: Position, me: 0 | 1): number {
  const mine = after[me]
  const theirs = after[me === 0 ? 1 : 0]
  switch (feature) {
    case 'blots': {
      // a blot only counts if an opponent checker is somewhere behind it
      let n = 0
      const theirFurthest = furthestBack(theirs) // in their numbering
      for (let i = 0; i < 24; i++) if (mine[i] === 1 && 25 - (i + 1) <= theirFurthest) n++
      return n
    }
    case 'hits':
      return theirs[24] - before[me === 0 ? 1 : 0][24]
    case 'homePoints':
      return mine.slice(0, 6).filter((c) => c >= 2).length
    case 'anchors':
      return mine.slice(18, 24).filter((c) => c >= 2).length
    case 'backCheckers':
      return mine.slice(18, 25).reduce((a, b) => a + b, 0)
    case 'racing':
      return pips(theirs) - pips(mine)
  }
}

function furthestBack(side: number[]): number {
  if (side[24]) return 25
  for (let i = 23; i >= 0; i--) if (side[i]) return i + 1
  return 0
}

const pips = (side: number[]) => side.reduce((a, c, i) => a + c * (i + 1), 0)

/** How much a character likes the position after a move, in equity. */
export function styleScore(p: Persona, before: Position, after: Position, me: 0 | 1): number {
  let s = 0
  for (const [f, w] of Object.entries(p.style) as [StyleFeature, number][]) s += w * styleFeature(f, before, after, me)
  return s
}
