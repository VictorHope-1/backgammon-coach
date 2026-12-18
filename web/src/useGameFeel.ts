// Small things that make a game feel smoother, shared by games against Monty and
// against friends: forced moves play themselves, the move can go without pressing
// Confirm, the screen stays on, and the phone buzzes when it's your turn.
import { useEffect, useRef, useState } from 'react'
import type { Play } from './game/rules'
import { buzz } from './haptics'
import { speedFactor, useSettings } from './settings/store'

const AUTO_CONFIRM_MS = 2500

interface MoveInput {
  forced?: Play
  complete: boolean
  play?: Play
  partial: unknown[]
}

/**
 * Plays forced moves, and (if turned on) the finished move, after a short pause.
 * `enabled`: it's your move and nothing else is in the way. Returns whether a move
 * is about to be played, so the screen can say so.
 */
export function useAutoPlay(input: MoveInput, enabled: boolean, play: (p: Play) => void): { autoPlaying: boolean } {
  const settings = useSettings()
  const pace = speedFactor(settings.speed)
  const playRef = useRef(play)
  useEffect(() => {
    playRef.current = play
  })

  const forced = enabled && settings.autoForced ? input.forced : undefined
  useEffect(() => {
    if (!forced) return
    const t = setTimeout(() => playRef.current(forced), 900 * pace)
    return () => clearTimeout(t)
  }, [forced, pace])

  const finished = enabled && settings.autoConfirm && input.complete && input.partial.length > 0 ? input.play : undefined
  useEffect(() => {
    if (!finished) return
    const t = setTimeout(() => playRef.current(finished), AUTO_CONFIRM_MS)
    return () => clearTimeout(t)
  }, [finished])

  return { autoPlaying: !!forced || !!finished }
}

/** Keep the screen on while `on` (and the setting allows it). */
export function useKeepAwake(on: boolean) {
  const { keepAwake } = useSettings()
  const want = on && keepAwake
  useEffect(() => {
    if (!want || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let stopped = false
    const get = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock
        .request('screen')
        .then((l) => {
          if (stopped) l.release().catch(() => {})
          else lock = l
        })
        .catch(() => {})
    }
    get()
    // the lock goes when the app is hidden; take it again when it comes back
    document.addEventListener('visibilitychange', get)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', get)
      lock?.release().catch(() => {})
    }
  }, [want])
}

/** A buzz each time it becomes your turn. */
export function useTurnBuzz(myTurn: boolean) {
  const was = useRef(myTurn)
  useEffect(() => {
    if (myTurn && !was.current) buzz('turn')
    was.current = myTurn
  }, [myTurn])
}

/** For the Undo button while a move is about to go: counts down visibly. */
export function useCountdown(running: boolean, ms = AUTO_CONFIRM_MS): number {
  const [left, setLeft] = useState(1)
  useEffect(() => {
    if (!running) {
      setLeft(1)
      return
    }
    const start = Date.now()
    const t = setInterval(() => setLeft(Math.max(0, 1 - (Date.now() - start) / ms)), 50)
    return () => clearInterval(t)
  }, [running, ms])
  return left
}
