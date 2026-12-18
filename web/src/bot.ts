// The gnubg-powered opponent. Always player 1.
import { evaluateCube, rankMoves } from './engine'
import { canDouble, currentPlays, double, drop, playMove, roll, take, type MatchState } from './game/match'
import { positionKey, type Position } from './game/rules'
import { levelInfo, noise, pickNoisy } from './levels'
import { personaInfo, styleScore } from './personas'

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
  // a character plays from Monty's quick evaluation with its own leanings
  const persona = personaInfo(m.persona)
  const { plies, noise: sd } = persona ? { plies: 0, noise: persona.noise } : levelInfo(m.level)
  if (g.phase === 'preRoll') {
    if (canDouble(m)) {
      const c = await evaluateCube(m, BOT, plies)
      const noDouble = c.noDouble + noise(sd)
      const doubled = Math.min(c.doubleTake + noise(sd), c.doubleDrop + noise(sd)) + (persona?.doubleBias ?? 0)
      if (doubled > noDouble) return double(m)
    }
    return roll(m)
  }
  if (g.phase === 'doubled') {
    // equities are from the doubler's (human's) side: take when taking is better for the bot
    const c = await evaluateCube(m, 0, plies)
    return c.doubleTake - (persona?.takeBias ?? 0) + noise(sd) <= c.doubleDrop + noise(sd) ? take(m) : drop(m)
  }
  if (g.phase === 'moving' && g.dice) {
    const plays = currentPlays(m)
    if (plays.length === 1) return playMove(m, plays[0])
    const ranked = await rankMoves(m, BOT, g.dice, plies)
    const scores = ranked.map((r) => {
      if (!persona) return r.equity
      const after: Position = [[], []]
      after[BOT] = r.board[1]
      after[0] = r.board[0]
      return r.equity + styleScore(persona, g.pos, after, BOT)
    })
    const chosen = ranked[pickNoisy(scores, sd)]
    const target = positionKey([chosen.board[0], chosen.board[1]] as Position)
    const play = plays.find((p) => positionKey(p.position) === target)
    if (!play) throw new Error(`engine move ${chosen.move} not found among legal plays`)
    return playMove(m, play)
  }
  throw new Error('bot has nothing to do')
}
