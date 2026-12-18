// Your own mistakes as puzzles. Every reviewed game you played (against Monty or a
// friend) is searched for your mistakes and blunders; each one becomes a puzzle
// you can replay until you find Monty's answer. They aren't rated. Whether you've
// solved each one is kept with your puzzle progress, so it follows you between devices.
import type { HistoryGame } from '../history'
import type { ReviewedDecision } from '../game/review'
import type { CubeAnswer, Puzzle, PuzzleMove } from './library'
import { applyMoveText } from './library'

/** Errors at least this bad become puzzles: mistakes and blunders. */
const MIN_LOSS = 0.08

export interface MistakePuzzle {
  puzzle: Puzzle
  /** The history entry the game is in, for "see it in the game". */
  historyId: string
  /** Position of the decision in that game's review. */
  decision: number
  /** What you played, and how much it cost. */
  played: string
  loss: number
  label: string
  savedAt: number
  opponent: string
}

export const mistakeId = (historyId: string, logIndex: number) => `my-${historyId.replace(/[^A-Za-z0-9-]/g, '-')}-${logIndex}`

export function mistakePuzzles(history: HistoryGame[]): MistakePuzzle[] {
  const out: MistakePuzzle[] = []
  for (const h of history) {
    if (!h.review) continue
    h.review.decisions.forEach((d, n) => {
      if (d.player !== 0 || d.label === 'forced' || d.loss < MIN_LOSS) return
      const puzzle = toPuzzle(d, h)
      if (puzzle)
        out.push({
          puzzle,
          historyId: h.id,
          decision: n,
          played: d.played,
          loss: d.loss,
          label: d.label,
          savedAt: h.savedAt,
          opponent: h.opponent ?? 'Monty',
        })
    })
  }
  // newest games first, worst errors first within a game
  return out.sort((a, b) => b.savedAt - a.savedAt || b.loss - a.loss)
}

function toPuzzle(d: ReviewedDecision, h: HistoryGame): Puzzle | null {
  const common = {
    id: mistakeId(h.id, d.index),
    rating: 0,
    themes: ['mine'],
    position: d.position,
    cube: d.cube,
    match: { length: h.matchLength, score: d.score },
  }
  if (d.kind === 'move') {
    if (!d.dice || d.alternatives.length < 2) return null
    const moves: PuzzleMove[] = d.alternatives.map((a) => ({
      text: a.text,
      equity: a.equity,
      loss: a.loss,
      probs: a.probs ?? (a.text === d.best ? (d.bestProbs ?? []) : a.text === d.played ? (d.playedProbs ?? []) : []),
      position: a.position ?? applyMoveText(d.position, a.text),
    }))
    return { ...common, kind: 'move', dice: d.dice, moves, legalCount: moves.length }
  }
  const eq = (name: string) => d.alternatives.find((a) => a.text.toLowerCase().startsWith(name))?.equity ?? 0
  if (d.kind === 'cube') {
    const doubled = d.best !== 'No double' && d.best !== 'No redouble'
    const answer: CubeAnswer = doubled ? 'double' : 'nodouble'
    const re = d.cube.owner !== -1 ? 'redouble' : 'double'
    return {
      ...common,
      kind: 'cube',
      answer,
      eval: { noDouble: eq('no '), doubleTake: eq(`${re}, take`), doublePass: eq(`${re}, pass`) },
      verdict: d.cubeText ?? '',
      doublerProbs: d.cubeProbs ?? [],
    }
  }
  // take or pass: the review shows these from your side, the puzzle wants the doubler's
  return {
    ...common,
    kind: 'take',
    answer: d.best === 'Take' ? 'take' : 'pass',
    eval: { noDouble: 0, doubleTake: -eq('take'), doublePass: -eq('pass') },
    verdict: d.cubeText ?? '',
    doublerProbs: d.cubeProbs ?? [],
  }
}
