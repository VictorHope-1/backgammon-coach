// Click-to-move input for the human (player 0): pick a checker, then a highlighted
// destination. Shared by the match screen and the puzzle screen.
import { useMemo, useState } from 'react'
import { diceFaces } from './components/Board'
import type { Dice } from './game/match'
import { applyStep, legalSequences, positionKey, type Play, type Position, type Step } from './game/rules'

const HUMAN = 0 as const

export function useMoveInput(pos: Position | null, dice: Dice | null, active: boolean) {
  const [partial, setPartial] = useState<Step[]>([])
  const [selected, setSelected] = useState<number | null>(null)

  const sequences = useMemo(() => (active && pos && dice ? legalSequences(pos, HUMAN, dice) : []), [active, pos, dice])
  const fullLength = sequences.length ? sequences[0].steps.length : 0
  const matching = sequences.filter((s) => partial.every((st, i) => s.steps[i] && s.steps[i].from === st.from && s.steps[i].to === st.to))
  const shownPos = useMemo(() => {
    if (!pos) return null
    let p = pos
    for (const st of partial) p = applyStep(p, HUMAN, st.from, st.to).pos
    return p
  }, [pos, partial])

  const k = partial.length
  const nextSteps = matching.map((s) => s.steps[k]).filter(Boolean)
  const sources = new Set(nextSteps.map((s) => s.from))
  const targetMap = selected === null ? new Map<number, Step[]>() : targetsFor(matching, k, selected)
  const complete = active && k === fullLength
  const noMoves = active && fullLength === 0

  const reset = () => {
    setPartial([])
    setSelected(null)
  }

  const onSource = (n: number) => setSelected(selected === n ? null : n)
  const onTarget = (n: number) => {
    const steps = targetMap.get(n)
    if (!steps) return
    const np = [...partial, ...steps]
    setPartial(np)
    const last = steps[steps.length - 1].to
    // keep the same checker selected if it can keep moving
    const still = sequences.some(
      (s) => np.every((st, i) => s.steps[i]?.from === st.from && s.steps[i]?.to === st.to) && s.steps[np.length]?.from === last,
    )
    setSelected(still && last !== 0 ? last : null)
  }

  /** Double-tap: move this checker with the bigger die that works (or both dice if neither works alone). */
  const onQuick = (n: number) => {
    const t = targetsFor(matching, k, n)
    let best: Step[] | undefined
    for (const steps of t.values()) {
      if (steps.length !== 1) continue
      if (!best || steps[0].die > best[0].die) best = steps
    }
    if (!best) for (const steps of t.values()) if (!best || steps.length < best.length) best = steps
    if (!best) return
    const np = [...partial, ...best]
    setPartial(np)
    setSelected(null)
  }

  /** The play, when every legal play ends in the same position: nothing to decide. */
  const forced: Play | undefined = active && k === 0 ? forcedPlay(sequences) : undefined

  /** The finished play, once every die that can be used has been used. */
  const play: Play | undefined = complete ? matching.find((s) => s.steps.length === k) : undefined

  const usedFlags = (() => {
    if (!dice || !active) return []
    const faces = diceFaces(dice)
    const flags = faces.map(() => false)
    for (const st of partial) {
      const i = faces.findIndex((f, j) => !flags[j] && f === st.die)
      if (i >= 0) flags[i] = true
    }
    return flags
  })()

  return {
    partial,
    selected,
    shownPos,
    sources: active && !complete ? sources : new Set<number>(),
    targets: new Set(targetMap.keys()),
    complete,
    noMoves,
    play,
    usedFlags,
    onSource,
    onTarget,
    onQuick,
    forced,
    reset,
  }
}

/** The play when every legal play ends in the same position (nothing to decide), else undefined. */
export function forcedPlay(sequences: Play[]): Play | undefined {
  if (sequences.length === 0 || sequences[0].steps.length === 0) return undefined
  return new Set(sequences.map((s) => positionKey(s.position))).size === 1 ? sequences[0] : undefined
}

/**
 * Where the selected checker can go next, and the steps that take it there: one
 * die, or two dice with the same checker. Single moves win, so a point (or bearing
 * off) reachable with one die never uses up two: 3/off with a 4 leaves the 1 for
 * another checker.
 */
export function targetsFor(matching: Play[], k: number, selected: number): Map<number, Step[]> {
  const targets = new Map<number, Step[]>()
  for (const s of matching) {
    const a = s.steps[k]
    if (a && a.from === selected && !targets.has(a.to)) targets.set(a.to, [a])
  }
  for (const s of matching) {
    const a = s.steps[k]
    const b = s.steps[k + 1]
    if (!a || a.from !== selected || !b || b.from !== a.to || a.to === 0) continue
    if (!targets.has(b.to)) targets.set(b.to, [a, b])
  }
  return targets
}
