// Tournaments between friends: pure bracket and round-robin logic. server.mjs keeps
// the tables and creates the matches; this file only decides who plays whom.
//
// A match here is { round, slot, a, b, winner } with player ids (b may be null for
// a bye in a knockout, which `a` wins straight away).

/** Shuffle a copy (Fisher-Yates). */
export function shuffle(list, rnd = Math.random) {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Number of rounds in a knockout for n players. */
export const knockoutRounds = (n) => Math.max(1, Math.ceil(Math.log2(n)))

/**
 * First round of a knockout. Players are seeded in the order given. Byes go to the
 * top seeds, spread so two byes never meet in round 2 (standard bracket order).
 */
export function knockoutFirstRound(players) {
  const rounds = knockoutRounds(players.length)
  const size = 2 ** rounds
  const order = bracketOrder(size) // seed numbers (1-based) per position
  const seat = order.map((s) => (s <= players.length ? players[s - 1] : null))
  const matches = []
  for (let slot = 0; slot < size / 2; slot++) {
    let a = seat[2 * slot]
    let b = seat[2 * slot + 1]
    if (a === null) [a, b] = [b, a]
    matches.push({ round: 1, slot, a, b, winner: b === null ? a : null })
  }
  return matches
}

/** 1 v 8, 4 v 5, 2 v 7, 3 v 6 ... so the top seeds only meet late. */
export function bracketOrder(size) {
  let order = [1]
  while (order.length < size) {
    const n = order.length * 2
    order = order.flatMap((s) => [s, n + 1 - s])
  }
  return order
}

/**
 * Matches that can be made now that some results are in: for each pair of finished
 * matches in a round, the match between their winners in the next round, if it
 * doesn't exist yet.
 */
export function knockoutNext(matches, rounds) {
  const out = []
  const at = new Map(matches.map((m) => [`${m.round}:${m.slot}`, m]))
  for (let round = 1; round < rounds; round++) {
    const inRound = matches.filter((m) => m.round === round)
    for (const m of inRound) {
      if (m.slot % 2) continue
      const other = at.get(`${round}:${m.slot + 1}`)
      const nextSlot = m.slot / 2
      if (!other || m.winner == null || other.winner == null || at.has(`${round + 1}:${nextSlot}`)) continue
      const made = { round: round + 1, slot: nextSlot, a: m.winner, b: other.winner, winner: null }
      out.push(made)
      at.set(`${round + 1}:${nextSlot}`, made)
    }
  }
  return out
}

/** The knockout's champion, once the final is decided. */
export function knockoutWinner(matches, rounds) {
  const final = matches.find((m) => m.round === rounds && m.slot === 0)
  return final?.winner ?? null
}

/** Everyone plays everyone once (circle method), as rounds so nobody plays twice in a round. */
export function roundRobin(players) {
  const list = players.length % 2 ? [...players, null] : players.slice()
  const n = list.length
  const matches = []
  for (let r = 0; r < n - 1; r++) {
    let slot = 0
    for (let i = 0; i < n / 2; i++) {
      const a = list[i]
      const b = list[n - 1 - i]
      if (a !== null && b !== null) matches.push({ round: r + 1, slot: slot++, a, b, winner: null })
    }
    // keep the first player fixed, rotate the rest
    list.splice(1, 0, list.pop())
  }
  return matches
}

/**
 * Round-robin table: wins first, then the head-to-head result between players level
 * on wins (when it's just two of them), then points won across the matches.
 * `points` maps "matchKey:playerId" to points won in that match (optional).
 */
export function standings(players, matches, points = new Map()) {
  const rows = new Map(players.map((id) => [id, { id, played: 0, wins: 0, losses: 0, points: 0 }]))
  for (const m of matches) {
    if (m.winner == null || m.b == null) continue
    const loser = m.winner === m.a ? m.b : m.a
    const w = rows.get(m.winner)
    const l = rows.get(loser)
    if (w) {
      w.played++
      w.wins++
    }
    if (l) {
      l.played++
      l.losses++
    }
    for (const id of [m.a, m.b]) {
      const r = rows.get(id)
      if (r) r.points += points.get(`${m.round}:${m.slot}:${id}`) ?? 0
    }
  }
  const beat = (x, y) => matches.some((m) => m.winner === x && (m.a === y || m.b === y))
  return [...rows.values()].sort((x, y) => {
    if (y.wins !== x.wins) return y.wins - x.wins
    const level = [...rows.values()].filter((r) => r.wins === x.wins)
    if (level.length === 2) {
      if (beat(x.id, y.id)) return -1
      if (beat(y.id, x.id)) return 1
    }
    return y.points - x.points
  })
}

export const roundRobinDone = (matches) => matches.every((m) => m.winner != null)
