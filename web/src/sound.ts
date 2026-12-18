// Board sounds: dice rattling and checkers landing. Made on the fly with the Web
// Audio API, so there are no sound files to download. Players can turn them off;
// the choice is kept in this browser.
import { useSyncExternalStore } from 'react'

const KEY = 'bg-coach-sound'
let on = typeof localStorage === 'undefined' || localStorage.getItem(KEY) !== 'off'
const listeners = new Set<() => void>()

export function soundOn(): boolean {
  return on
}

export function setSound(v: boolean) {
  on = v
  localStorage.setItem(KEY, v ? 'on' : 'off')
  listeners.forEach((l) => l())
  if (v) checker() // so you hear that it's back on
}

export function useSound(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => on,
  )
}

let ctx: AudioContext | null = null
function audio(): AudioContext | null {
  if (!on || typeof window === 'undefined' || !('AudioContext' in window)) return null
  ctx ??= new AudioContext()
  // browsers start audio suspended until the page has been tapped
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

let noiseBuf: AudioBuffer | null = null
function noise(c: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf
  const len = Math.floor(c.sampleRate * 0.25)
  noiseBuf = c.createBuffer(1, len, c.sampleRate)
  const d = noiseBuf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  return noiseBuf
}

/** A short knock: filtered noise with a fast decay, plus a low thud. */
function knock(c: AudioContext, at: number, pitch: number, gain: number, length = 0.06) {
  const src = c.createBufferSource()
  src.buffer = noise(c)
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = pitch
  bp.Q.value = 3
  const g = c.createGain()
  g.gain.setValueAtTime(gain, at)
  g.gain.exponentialRampToValueAtTime(0.001, at + length)
  src.connect(bp).connect(g).connect(c.destination)
  src.start(at, Math.random() * 0.15, length + 0.02)

  const osc = c.createOscillator()
  osc.frequency.setValueAtTime(pitch / 8, at)
  osc.frequency.exponentialRampToValueAtTime(pitch / 16, at + length)
  const og = c.createGain()
  og.gain.setValueAtTime(gain * 0.6, at)
  og.gain.exponentialRampToValueAtTime(0.001, at + length)
  osc.connect(og).connect(c.destination)
  osc.start(at)
  osc.stop(at + length + 0.02)
}

/** A checker put down on the board. */
export function checker(delay = 0) {
  const c = audio()
  if (!c) return
  knock(c, c.currentTime + delay, 1700 + Math.random() * 300, 0.5)
}

/** A checker sent to the bar: a harder double knock. */
export function hit(delay = 0) {
  const c = audio()
  if (!c) return
  const t = c.currentTime + delay
  knock(c, t, 1300, 0.7, 0.08)
  knock(c, t + 0.07, 1500, 0.4)
}

/** Dice shaken and thrown: a handful of quick clicks, then two landing. */
export function dice() {
  const c = audio()
  if (!c) return
  const t = c.currentTime
  for (let i = 0; i < 6; i++) knock(c, t + i * 0.035 + Math.random() * 0.02, 2600 + Math.random() * 900, 0.18, 0.03)
  knock(c, t + 0.28, 2100, 0.45, 0.05)
  knock(c, t + 0.36, 2300, 0.35, 0.05)
}

/** The cube turned. */
export function cube() {
  const c = audio()
  if (!c) return
  knock(c, c.currentTime, 900, 0.6, 0.1)
}
