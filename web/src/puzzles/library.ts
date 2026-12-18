// The puzzle library: positions from gnubg self-play where one answer is clearly
// best, verified at 2-ply and 3-ply (tools/puzzles/). Loaded once from
// /puzzles/library.json and cached by the service worker for offline use.
import type { Cube, Dice } from '../game/match'
import { applyStep, BAR, OFF, type Position, type Side } from '../game/rules'

/** Raw library entry, as written by tools/puzzles/build.py. */
export interface RawPuzzle {
  id: string
  k: 'm' | 'c' | 't'
  r: number
  th: string[]
  b: string
  d?: [number, number]
  mv?: [string, number, number[], string?][]
  n?: number
  cv?: number
  co?: 'c' | 'm'
  ml?: number
  sc?: [number, number]
  a?: 'double' | 'nodouble' | 'take' | 'pass'
  ev?: [number, number, number]
  vt?: string
  p?: number[]
}

export interface PuzzleMove {
  text: string
  /** Cubeful equity for the player on roll after this move. */
  equity: number
  /** Equity lost against the best move (0 for the best). */
  loss: number
  /** gnubg's [win, win gammon, win backgammon, lose gammon, lose backgammon] after the move. */
  probs: number[]
  /** Position after the move, absolute: [you, opponent]. */
  position: Position
}

export type CubeAnswer = 'double' | 'nodouble' | 'take' | 'pass'

interface Common {
  id: string
  rating: number
  themes: string[]
  /** Always from your point of view: you are player 0, at the bottom, moving 24 to 1. */
  position: Position
  cube: Cube
  match: { length: number; score: [number, number] } // score = [you, opponent]
}

export interface MovePuzzle extends Common {
  kind: 'move'
  dice: Dice
  /** gnubg's top choices, best first. */
  moves: PuzzleMove[]
  legalCount: number
}

export interface CubePuzzle extends Common {
  /** 'cube': you're on roll, double or not. 'take': the opponent doubled you, take or pass. */
  kind: 'cube' | 'take'
  answer: CubeAnswer
  /** Doubler's normalised cubeful equities: no double, double/take, double/pass (pass is 1.0). */
  eval: { noDouble: number; doubleTake: number; doublePass: number }
  /** gnubg's verdict, e.g. "Double, take" or "Too good to redouble, pass". */
  verdict: string
  /** The doubler's [win, win gammon, win backgammon, lose gammon, lose backgammon]. */
  doublerProbs: number[]
}

export type Puzzle = MovePuzzle | CubePuzzle

function side(s: string): Side {
  return [...s].map((c) => c.charCodeAt(0) - 97)
}

/** 50-char board from the generator: opponent then player on roll. */
function board(s: string): [Side, Side] {
  return [side(s.slice(0, 25)), side(s.slice(25))]
}

export function decode(r: RawPuzzle): Puzzle {
  const [opp, mover] = board(r.b)
  if (r.k === 'm') {
    const best = r.mv![0][1]
    return {
      kind: 'move',
      id: r.id,
      rating: r.r,
      themes: r.th,
      position: [mover, opp],
      cube: { value: 1, owner: -1 },
      match: { length: 0, score: [0, 0] },
      dice: r.d!,
      legalCount: r.n ?? r.mv!.length,
      moves: r.mv!.map(([text, equity, probs, b]) => {
        const position: Position = b ? [board(b)[1], board(b)[0]] : applyMoveText([mover, opp], text)
        return { text, equity, loss: Math.max(0, best - equity), probs, position }
      }),
    }
  }
  // Cube puzzles are stored from the doubler's side. In a take puzzle you are the one doubled.
  const take = r.k === 't'
  const position: Position = take ? [opp, mover] : [mover, opp]
  const score = r.sc ?? [0, 0]
  const doublerOwns = r.co === 'm'
  return {
    kind: take ? 'take' : 'cube',
    id: r.id,
    rating: r.r,
    themes: r.th,
    position,
    cube: { value: r.cv ?? 1, owner: doublerOwns ? (take ? 1 : 0) : -1 },
    match: { length: r.ml ?? 0, score: take ? [score[1], score[0]] : [score[0], score[1]] },
    answer: r.a!,
    eval: { noDouble: r.ev![0], doubleTake: r.ev![1], doublePass: r.ev![2] },
    verdict: r.vt ?? '',
    doublerProbs: r.p ?? [],
  }
}

/**
 * Apply a move in gnubg's notation ("13/7* 8/7", "bar/22 6/off", "8/4(2)", or a hit on the way like 24/20* then /16)
 * for player 0. Each hop moves one checker; a hit is wherever a single opposing
 * checker stands on a landing point (gnubg writes the in-between point when a hit
 * happens on the way, so a plain "24/14" never passes over a hit).
 */
export function applyMoveText(pos: Position, text: string): Position {
  let p = pos
  for (const token of text.trim().split(/\s+/)) {
    const m = /^(.*?)(?:\((\d)\))?$/.exec(token)!
    const times = m[2] ? Number(m[2]) : 1
    const pts = m[1].replace(/\*/g, '').split('/').map((x) => (x === 'bar' ? BAR : x === 'off' ? OFF : Number(x)))
    for (let t = 0; t < times; t++) for (let i = 0; i + 1 < pts.length; i++) p = applyStep(p, 0, pts[i], pts[i + 1]).pos
  }
  return p
}

let loading: Promise<Puzzle[]> | null = null

export function loadLibrary(): Promise<Puzzle[]> {
  if (!loading) {
    loading = fetch('/puzzles/library.json')
      .then((r) => {
        if (!r.ok) throw new Error(`Couldn't load the puzzles (${r.status}).`)
        return r.json() as Promise<{ puzzles: RawPuzzle[] }>
      })
      .then((d) => d.puzzles.map(decode))
      .catch((e) => {
        loading = null
        throw e
      })
  }
  return loading
}

export interface ThemeInfo {
  name: string
  blurb: string
  /** Shown with the answer: the general idea behind puzzles of this theme. */
  tip: string
}

export const THEMES: Record<string, ThemeInfo> = {
  opening: {
    name: 'Openings',
    blurb: 'The first moves of the game.',
    tip: 'Early on, making the 5-point and bar point and splitting the back checkers to fight for anchors usually beat slower plays.',
  },
  hitting: {
    name: 'Hitting',
    blurb: 'Should you hit?',
    tip: 'A hit gains a tempo and costs the opponent pips. It\'s usually right unless it leaves a direct return shot into a strong board.',
  },
  blitz: {
    name: 'Blitz',
    blurb: 'Attack while the opponent is on the bar.',
    tip: 'When the opponent is on the bar against a strong home board, hitting loose and attacking more checkers often wins gammons.',
  },
  pointmaking: {
    name: 'Making points',
    blurb: 'Build your board.',
    tip: 'The most valuable points are your 5-point, 4-point and bar point. Points in front of the opponent block their back checkers.',
  },
  priming: {
    name: 'Priming',
    blurb: 'Trap checkers behind a wall.',
    tip: 'A prime of consecutive points traps checkers behind it. Six in a row is a full prime and nothing gets past it.',
  },
  anchor: {
    name: 'Anchors',
    blurb: 'Secure a point in the opponent\'s board.',
    tip: 'An advanced anchor (on the opponent\'s 5- or 4-point) gives you a safe landing spot and makes the opponent\'s blitz much harder.',
  },
  backgame: {
    name: 'Back games',
    blurb: 'Holding two anchors deep in their board.',
    tip: "A back game comes down to timing. You need to keep your board together while you wait for a shot.",
  },
  escaping: {
    name: 'Escaping',
    blurb: 'Bring the back checkers home.',
    tip: 'Running a back checker before the opponent builds a prime can save the game, especially when you lead or are even in the race.',
  },
  entering: {
    name: 'Entering from the bar',
    blurb: 'Coming in, then making the most of the rest of the roll.',
    tip: "Entering from the bar comes first. What matters is what you do with the rest of the roll.",
  },
  contactbearoff: {
    name: 'Bearing off against contact',
    blurb: 'Bearing off while the opponent still holds a point.',
    tip: 'Against an anchor, clear points from the back and avoid gaps. Leaving a blot when you could play safe often costs the game.'
,
  },
  bearoff: {
    name: 'Bear-off',
    blurb: 'A straight race to get your checkers off.',
    tip: 'Bear off a checker whenever you can, and fill gaps so that fewer rolls miss next turn.',
  },
  race: {
    name: 'Racing',
    blurb: 'No more contact. Get checkers home without wasting pips.',
    tip: 'In a race, avoid wasting pips: bring checkers into your home board with as little waste as possible, aiming for the 6-point area.',
  },
  positional: {
    name: 'Positional',
    blurb: 'Quiet moves that set up the next roll.',
    tip: 'When nothing is urgent, place builders where they can make the points you want next turn, and keep your position flexible.',
  },
  double: {
    name: 'Double!',
    blurb: 'Is it time to turn the cube?',
    tip: 'Double when your position is strong but the opponent can still take, or when you are so strong they must pass.',
  },
  nodouble: {
    name: 'Not yet',
    blurb: 'Tempting, but not strong enough to double.',
    tip: 'Doubling too early hands the opponent the cube for free. You want market losers (rolls that would make them pass next turn) before you double.',
  },
  toogood: {
    name: 'Too good to double',
    blurb: 'Play on for the gammon.',
    tip: 'If the opponent would pass but you win many gammons by playing on, keep the cube and play for the gammon.',
  },
  take: { name: 'Take', blurb: 'You\'ve been doubled and should take.', tip: 'In money play you need about 25% to take (a little less thanks to owning the cube), more if you lose many gammons.' },
  pass: { name: 'Pass', blurb: 'You\'ve been doubled and should pass.', tip: 'Passing costs one point for sure. Take only when playing on at double stakes loses less than that on average.' },
  redouble: { name: 'Redoubles', blurb: 'Cube decisions when you already own the cube.', tip: 'Owning the cube is worth something, so you need a stronger position before you give it back with a redouble.' },
  matchplay: { name: 'Match play', blurb: 'Cube decisions at a match score.', tip: 'The match score changes the take points and the value of gammons, so the same position can be a double at one score and not at another.' },
  racecube: { name: 'Race cube', blurb: 'Cube decisions in a pure race.', tip: 'A common guide in long races (pips over 100): double with an 8% lead, redouble with 9%, and take up to a 12% deficit.' },
  mine: { name: 'From your games', blurb: 'A mistake you made in one of your own games.', tip: '' },
  contactcube: { name: 'Contact cube', blurb: 'Cube decisions with contact.', tip: "With contact, count your threats. If the next exchange could leave them with a pass, it's often time to double." },
}

/** Theme groups shown on the puzzles home screen. */
export const THEME_GROUPS: { title: string; themes: string[] }[] = [
  { title: 'Checker play', themes: ['opening', 'hitting', 'blitz', 'pointmaking', 'priming', 'anchor', 'escaping', 'entering', 'backgame', 'positional'] },
  { title: 'Endgame', themes: ['contactbearoff', 'bearoff', 'race'] },
  { title: 'Cube', themes: ['double', 'nodouble', 'toogood', 'take', 'pass', 'redouble', 'matchplay', 'racecube'] },
]

export function themeName(t: string): string {
  return THEMES[t]?.name ?? t
}

export function kindName(p: Puzzle): string {
  return p.kind === 'move' ? 'Checker play' : p.kind === 'cube' ? 'Double or not' : 'Take or pass'
}
