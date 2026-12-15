// Click-to-move input for the human (player 0): pick a checker, then a highlighted
// destination. Shared by the match screen and the puzzle screen.
import { useMemo, useState } from 'react'
import { diceFaces } from './components/Board'
import type { Dice } from './game/match'
import { applyStep, legalSequences, type Play, type Position, type Step } from './game/rules'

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
  // destinations for the selected checker: one die, or two dice with the same checker
  const targetMap = new Map<number, Step[]>()
  if (selected !== null) {
    for (const s of matching) {
      const a = s.steps[k]
      if (!a || a.from !== selected) continue
      if (!targetMap.has(a.to)) targetMap.set(a.to, [a])
      const b = s.steps[k + 1]
      if (b && b.from === a.to && a.to !== 0 && !targetMap.has(b.to)) targetMap.set(b.to, [a, b])
    }
  }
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
    reset,
  }
}
