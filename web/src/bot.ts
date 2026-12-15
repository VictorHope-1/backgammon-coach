// The gnubg-powered opponent. Always player 1.
import { evaluateCube, rankMoves } from './engine'
import { canDouble, currentPlays, double, drop, playMove, roll, take, type MatchState } from './game/match'
import { positionKey, type Position } from './game/rules'
import { levelInfo, noise, pickNoisy } from './levels'

export const BOT = 1 as const

/** Does the bot need to act in this state? */
export function botToAct(m: MatchState): boolean {
  const g = m.game
  if (g.phase === 'preRoll' || g.phase === 'moving') return g.turn === BOT
  if (g.phase === 'doubled') return g.turn !== BOT // bot answers the human's double
  return false
}

/** Take one bot action and return the new state. */
export async function botStep(m: MatchState): Promise<MatchState> {
  const g = m.game
  const { plies, noise: sd } = levelInfo(m.level)
  if (g.phase === 'preRoll') {
    if (canDouble(m)) {
      const c = await evaluateCube(m, BOT, plies)
      const noDouble = c.noDouble + noise(sd)
      const doubled = Math.min(c.doubleTake + noise(sd), c.doubleDrop + noise(sd))
      if (doubled > noDouble) return double(m)
    }
    return roll(m)
  }
  if (g.phase === 'doubled') {
    // equities are from the doubler's (human's) side: take when taking is better for the bot
    const c = await evaluateCube(m, 0, plies)
    return c.doubleTake + noise(sd) <= c.doubleDrop + noise(sd) ? take(m) : drop(m)
  }
  if (g.phase === 'moving' && g.dice) {
    const plays = currentPlays(m)
    if (plays.length === 1) return playMove(m, plays[0])
    const ranked = await rankMoves(m, BOT, g.dice, plies)
    const chosen = ranked[pickNoisy(ranked.map((r) => r.equity), sd)]
    const target = positionKey([chosen.board[0], chosen.board[1]] as Position)
    const play = plays.find((p) => positionKey(p.position) === target)
    if (!play) throw new Error(`engine move ${chosen.move} not found among legal plays`)
    return playMove(m, play)
  }
  throw new Error('bot has nothing to do')
}
