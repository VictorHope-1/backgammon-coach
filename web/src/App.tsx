import { useEffect, useMemo, useState } from 'react'
import './App.css'
import { BOT, botStep, botToAct } from './bot'
import { Board, diceFaces } from './components/Board'
import { AccuracyBadge, Review } from './components/Review'
import { deleteMatch, historyByMatch, loadHistory, matchIdOf, recordMatch, type HistoryMatch } from './history'
import { engineHealthy } from './engine'
import {
  abandonMatch,
  canDouble,
  currentPlays,
  double,
  drop,
  newMatch,
  nextGame,
  openingRoll,
  playMove,
  roll,
  take,
  type MatchState,
} from './game/match'
import { applyStep, legalSequences, pipCount, stepsToText, type Step } from './game/rules'

const SAVE_KEY = 'bg-coach-match'
const HUMAN = 0 as const
const NO_MOVE_PAUSE_MS = 1500

function load(): MatchState | null {
  try {
    const s = localStorage.getItem(SAVE_KEY)
    return s ? (JSON.parse(s) as MatchState) : null
  } catch {
    return null
  }
}

export default function App() {
  const [match, setMatch] = useState<MatchState | null>(load)
  const [partial, setPartial] = useState<Step[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [thinking, setThinking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [engineOk, setEngineOk] = useState<boolean | null>(null)
  const [reviewing, setReviewing] = useState<string | null>(null) // history id
  const [historyVersion, setHistoryVersion] = useState(0)

  useEffect(() => {
    engineHealthy().then(setEngineOk)
  }, [])

  useEffect(() => {
    if (match) {
      localStorage.setItem(SAVE_KEY, JSON.stringify(match))
      recordMatch(match)
    }
    else localStorage.removeItem(SAVE_KEY)
  }, [match])

  // Let the bot act whenever it's its turn.
  useEffect(() => {
    if (!match || !botToAct(match) || error) return
    let cancelled = false
    setThinking(true)
    const delay = new Promise((r) => setTimeout(r, 700))
    botStep(match)
      .then(async (next) => {
        await delay
        if (!cancelled) setMatch(next)
      })
      .catch((e) => !cancelled && setError(String(e.message ?? e)))
      .finally(() => !cancelled && setThinking(false))
    return () => {
      cancelled = true
    }
  }, [match, error])

  const g = match?.game
  const humanMoving = !!g && g.phase === 'moving' && g.turn === HUMAN && !!g.dice

  const sequences = useMemo(
    () => (humanMoving && g?.dice ? legalSequences(g.pos, HUMAN, g.dice) : []),
    [humanMoving, g?.pos, g?.dice],
  )
  const fullLength = sequences.length ? sequences[0].steps.length : 0
  const matching = sequences.filter((s) =>
    partial.every((st, i) => s.steps[i] && s.steps[i].from === st.from && s.steps[i].to === st.to),
  )
  const shownPos = useMemo(() => {
    if (!g) return null
    let pos = g.pos
    for (const st of partial) pos = applyStep(pos, HUMAN, st.from, st.to).pos
    return pos
  }, [g, partial])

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
  const complete = humanMoving && k === fullLength
  const noMoves = humanMoving && fullLength === 0

  // With no legal moves, show the dice briefly, then end the turn automatically.
  useEffect(() => {
    if (!noMoves || !match) return
    const t = setTimeout(() => {
      setMatch((cur) => (cur === match ? playMove(cur, currentPlays(cur)[0]) : cur))
    }, NO_MOVE_PAUSE_MS)
    return () => clearTimeout(t)
  }, [noMoves, match])

  const resetMove = () => {
    setPartial([])
    setSelected(null)
  }

  const act = (fn: (m: MatchState) => MatchState) => {
    if (!match) return
    try {
      setMatch(fn(match))
      resetMove()
    } catch (e) {
      setError(String((e as Error).message))
    }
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

  const confirm = () => {
    if (!match || !complete) return
    const seq = matching.find((s) => s.steps.length === k)
    if (seq) act((m) => playMove(m, seq))
  }

  const usedFlags = (() => {
    if (!g?.dice || g.turn !== HUMAN) return []
    const faces = diceFaces(g.dice)
    const flags = faces.map(() => false)
    for (const st of partial) {
      const i = faces.findIndex((f, j) => !flags[j] && f === st.die)
      if (i >= 0) flags[i] = true
    }
    return flags
  })()

  const reviewed = reviewing ? loadHistory().find((h) => h.id === reviewing) : undefined
  if (reviewed) {
    return (
      <Review
        key={reviewed.id}
        game={reviewed.game}
        matchLength={reviewed.matchLength}
        historyId={reviewed.id}
        subtitle={`${reviewed.matchLength}-point match · ${formatDate(reviewed.savedAt)}`}
        onClose={() => {
          setReviewing(null)
          setHistoryVersion((v) => v + 1)
        }}
      />
    )
  }

  if (!match || !g || !shownPos)
    return (
      <Setup
        onStart={(n) => setMatch(newMatch(n))}
        engineOk={engineOk}
        history={historyByMatch()}
        historyVersion={historyVersion}
        onReview={setReviewing}
        onDelete={(id) => {
          deleteMatch(id)
          setHistoryVersion((v) => v + 1)
        }}
      />
    )

  const status = noMoves ? 'No legal moves. Your turn passes…' : statusText(match, thinking)

  const finishedGames = [...match.games, ...(g.phase === 'gameOver' || g.phase === 'matchOver' ? [g] : [])].filter(
    (x) => x.log.length > 0,
  )
  const gameId = (n: number) => `${matchIdOf(match)}:${n}`
  const thisMatch = g.phase === 'matchOver' ? historyByMatch().find((h) => h.matchId === matchIdOf(match)) : undefined

  return (
    <div className="app">
      <header>
        <h1>Backgammon Coach</h1>
        <div className="score">
          <span className="you">You {match.score[0]}</span>
          <span className="sep">–</span>
          <span className="bot">{match.score[1]} gnubg</span>
          <span className="len">
            Match to {match.length}
            {g.crawford ? ' · Crawford game' : ''}
          </span>
        </div>
      </header>

      {engineOk === false && <div className="banner">The engine isn't reachable. Start it with <code>npm run engine</code>.</div>}
      {error && (
        <div className="banner">
          {error} <button onClick={() => setError(null)}>Retry</button>
        </div>
      )}

      <Board
        pos={shownPos}
        dice={g.dice}
        usedFlags={usedFlags}
        diceOwner={g.dice ? g.turn : null}
        cube={g.cube}
        sources={humanMoving && !complete ? sources : new Set()}
        selected={selected}
        targets={new Set(targetMap.keys())}
        onSource={onSource}
        onTarget={onTarget}
      />

      <div className="panel">
        <div className="pips">
          Pips: you {pipCount(shownPos[0])} · gnubg {pipCount(shownPos[1])}
        </div>
        <div className="status">{status}</div>
        {thisMatch && thisMatch.reviewed > 0 && (
          <div className="matchAccuracy">
            Your match accuracy: <AccuracyBadge s={thisMatch.summary[0]} /> ({thisMatch.reviewed} of {thisMatch.games.length} games reviewed)
          </div>
        )}
        {partial.length > 0 && <div className="moveText">{stepsToText(partial)}</div>}
        <div className="buttons">
          {g.phase === 'opening' && <button onClick={() => act((m) => openingRoll(m))}>Roll to start</button>}
          {g.phase === 'preRoll' && g.turn === HUMAN && (
            <>
              <button onClick={() => act((m) => roll(m))}>Roll</button>
              {canDouble(match) && (
                <button className="secondary" onClick={() => act(double)}>
                  Double to {g.cube.value * 2}
                </button>
              )}
            </>
          )}
          {g.phase === 'doubled' && g.turn === BOT && (
            <>
              <button onClick={() => act(take)}>Take</button>
              <button className="secondary" onClick={() => act(drop)}>
                Pass
              </button>
            </>
          )}
          {humanMoving && !noMoves && (
            <>
              <button disabled={!complete} onClick={confirm}>
                Confirm move
              </button>
              <button className="secondary" disabled={partial.length === 0} onClick={resetMove}>
                Undo
              </button>
            </>
          )}
          {g.phase === 'gameOver' && <button onClick={() => act(nextGame)}>Next game</button>}
          {g.phase === 'gameOver' && (
            <button className="secondary" onClick={() => setReviewing(gameId(g.number))}>
              Review this game
            </button>
          )}
          {g.phase === 'matchOver' && <button onClick={() => { setReviewing(null); setMatch(null) }}>New match</button>}
          {g.phase === 'matchOver' &&
            finishedGames.map((x) => (
              <button key={x.number} className="secondary" onClick={() => setReviewing(gameId(x.number))}>
                Review game {x.number}
              </button>
            ))}
          {g.phase !== 'matchOver' && (
            <button className="link" onClick={() => confirmAbandon() && act(abandonMatch)}>
              Abandon match
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function confirmAbandon() {
  return window.confirm('Abandon this match?')
}

function statusText(m: MatchState, thinking: boolean): string {
  const g = m.game
  if (g.phase === 'matchOver' && m.abandoned) return 'Match abandoned. You can still review the games played.'
  if (g.phase === 'matchOver') return m.winner === HUMAN ? 'You won the match!' : 'gnubg won the match.'
  if (g.phase === 'gameOver' && g.result) {
    const who = g.result.winner === HUMAN ? 'You win' : 'gnubg wins'
    const how = g.result.dropped ? ' (double passed)' : g.result.kind === 3 ? ' with a backgammon' : g.result.kind === 2 ? ' with a gammon' : ''
    return `${who} ${g.result.points} point${g.result.points > 1 ? 's' : ''}${how}.`
  }
  if (g.phase === 'opening') return `Game ${g.number}. Roll to see who starts.`
  if (thinking) return g.phase === 'doubled' ? 'gnubg is considering your double…' : 'gnubg is thinking…'
  if (g.phase === 'doubled') return g.turn === BOT ? `gnubg doubles to ${g.cube.value * 2}. Take or pass?` : ''
  if (g.turn === HUMAN) {
    if (g.phase === 'preRoll') return 'Your turn.'
    if (g.phase === 'moving') return 'Click a checker, then where to move it.'
  }
  return ''
}

function formatDate(t: number) {
  return new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function matchResult(h: HistoryMatch): string {
  const [you, bot] = h.score
  if (h.abandoned) return `Abandoned at ${you}–${bot}`
  if (you >= h.matchLength) return `You won ${you}–${bot}`
  if (bot >= h.matchLength) return `gnubg won ${bot}–${you}`
  return `In progress, ${you}–${bot}`
}

function gameResult(g: HistoryMatch['games'][number]): string {
  const r = g.game.result
  if (!r) return g.abandoned ? 'Abandoned' : 'Unfinished'
  const who = r.winner === HUMAN ? 'You won' : 'gnubg won'
  const how = r.dropped ? ', double passed' : r.kind === 3 ? ', backgammon' : r.kind === 2 ? ', gammon' : ''
  return `${who} ${r.points} pt${r.points > 1 ? 's' : ''}${how}`
}

interface SetupProps {
  onStart: (n: number) => void
  engineOk: boolean | null
  history: HistoryMatch[]
  historyVersion: number
  onReview: (id: string) => void
  onDelete: (matchId: string) => void
}

function Setup({ onStart, engineOk, history, onReview, onDelete }: SetupProps) {
  return (
    <div className="app setup">
      <h1>Backgammon Coach</h1>
      <p>Play a match against GNU Backgammon.</p>
      <div className="buttons">
        {[1, 3, 5, 7].map((n) => (
          <button key={n} onClick={() => onStart(n)}>
            {n}-point match
          </button>
        ))}
      </div>
      {engineOk === false && <div className="banner">The engine isn't reachable. Start it with <code>npm run engine</code>.</div>}

      {history.length > 0 && (
        <section className="history">
          <h2>Past games</h2>
          {history.map((h) => (
            <div key={h.matchId} className="historyMatch">
              <div className="historyHead">
                <strong>{h.matchLength}-point match</strong>
                <span className="muted">{formatDate(h.startedAt)}</span>
                <span>{matchResult(h)}</span>
                {h.reviewed > 0 && (
                  <span className="muted">
                    <AccuracyBadge s={h.summary[0]} />
                    {h.reviewed < h.games.length && ` (${h.reviewed} of ${h.games.length} games reviewed)`}
                  </span>
                )}
                <button className="link" onClick={() => window.confirm('Delete this match from your history?') && onDelete(h.matchId)}>
                  Delete
                </button>
              </div>
              {h.games.map((x) => (
                <div key={x.id} className="historyGame">
                  <span>Game {x.number}</span>
                  <span className="muted">{gameResult(x)}</span>
                  <span className="muted">{x.review ? <AccuracyBadge s={x.review.summary[0]} /> : 'Not reviewed yet'}</span>
                  <button className="secondary small" onClick={() => onReview(x.id)}>
                    {x.review ? 'Open review' : 'Review'}
                  </button>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
