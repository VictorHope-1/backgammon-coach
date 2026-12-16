// Bot strength. Weaker levels search less deeply and add random "noise" to gnubg's
// equities before choosing, the same way gnubg's own Beginner/Intermediate/Advanced
// players work: the noise is a normal error with this standard deviation, added to
// each candidate's equity, so the bot sometimes picks a worse play. Easy, Medium and
// Hard use gnubg's Beginner (0.06), Intermediate (0.04) and Advanced (0.015) settings.
export type BotLevel = 'easy' | 'medium' | 'hard' | 'expert'

export interface LevelInfo {
  id: BotLevel
  name: string
  hint: string
  /** gnubg lookahead (0 = neural net only, 2 = full strength). */
  plies: number
  /** Standard deviation of the equity noise, in cubeless equity units. */
  noise: number
}

export const LEVELS: LevelInfo[] = [
  { id: 'easy', name: 'Easy', hint: 'Makes obvious mistakes', plies: 0, noise: 0.06 },
  { id: 'medium', name: 'Medium', hint: 'Club player, slips up now and then', plies: 0, noise: 0.04 },
  { id: 'hard', name: 'Hard', hint: 'Strong player, hardly ever slips', plies: 0, noise: 0.015 },
  { id: 'expert', name: 'Expert', hint: 'Monty at full strength', plies: 2, noise: 0 },
]

/** Matches saved before levels existed were played at full strength. */
export const DEFAULT_LEVEL: BotLevel = 'expert'

export function levelInfo(id: BotLevel | undefined): LevelInfo {
  return LEVELS.find((l) => l.id === id) ?? LEVELS.find((l) => l.id === DEFAULT_LEVEL)!
}

/** A normally distributed error with standard deviation `sd` (Box-Muller). */
export function noise(sd: number, rand: () => number = Math.random): number {
  if (sd <= 0) return 0
  const u = 1 - rand() // (0, 1], so log is finite
  const v = rand()
  return sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

/** Index of the option with the highest noisy score. */
export function pickNoisy(scores: number[], sd: number, rand: () => number = Math.random): number {
  let best = 0
  let bestScore = -Infinity
  scores.forEach((s, i) => {
    const n = s + noise(sd, rand)
    if (n > bestScore) {
      bestScore = n
      best = i
    }
  })
  return best
}
