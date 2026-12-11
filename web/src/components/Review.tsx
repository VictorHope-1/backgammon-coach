// Post-game review screen: step through every decision with gnubg's verdict.
import { useEffect, useState } from 'react'
import type { GameState } from '../game/match'
import { reviewGame, type GameReview, type Label, type ReviewedDecision } from '../game/review'
import type { Player } from '../game/rules'
import { Board } from './Board'

const NAMES: [string, string] = ['You', 'gnubg']
const LABEL_TEXT: Record<Label | 'forced', string> = {
  best: 'Best',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
  forced: 'Forced',
}
const LABEL_ORDER: Label[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder']
const BAD = new Set<string>(['inaccuracy', 'mistake', 'blunder'])

// Reviews are kept for the session so going back to a game doesn't re-run gnubg.
const cache = new Map<string, GameReview>()
const cacheKey = (g: GameState, length: number) => `${length}:${g.number}:${g.log.length}:${JSON.stringify(g.log.at(-1))}`

type View = 'before' | 'played' | 'best'

interface Props {
  game: GameState
  matchLength: number
  onClose: () => void
}

export function Review({ game, matchLength, onClose }: Props) {
  const key = cacheKey(game, matchLength)
  const [review, setReview] = useState<GameReview | null>(() => cache.get(key) ?? null)
  const [progress, setProgress] = useState<[number, number]>([0, 0])
  const [error, setError] = useState<string | null>(null)
  const [i, setI] = useState(0)
  const [view, setView] = useState<View>('before')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (cache.has(key)) return
    let cancelled = false
    reviewGame(game, matchLength, undefined, (done, total) => !cancelled && setProgress([done, total]))
      .then((r) => {
        cache.set(key, r)
        if (!cancelled) setReview(r)
      })
      .catch((e) => !cancelled && setError(String(e.message ?? e)))
    return () => {
      cancelled = true
    }
  }, [key, game, matchLength, attempt])

  const decisions = review?.decisions ?? []
  const d: ReviewedDecision | undefined = decisions[i]

  const go = (n: number) => {
    if (n < 0 || n >= decisions.length) return
    setI(n)
    setView('before')
  }
  const nextBad = (dir: 1 | -1) => {
    for (let n = i + dir; n >= 0 && n < decisions.length; n += dir) {
      if (decisions[n].player === 0 && BAD.has(decisions[n].label)) return go(n)
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(i + 1)
      else if (e.key === 'ArrowLeft') go(i - 1)
      else if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (error) {
    return (
      <div className="app">
        <ReviewHeader game={game} onClose={onClose} />
        <div className="banner">
          The review couldn't finish: {error} <button onClick={() => {
            setError(null)
            setAttempt(attempt + 1)
          }}>Try again</button>
        </div>
      </div>
    )
  }

  if (!review) {
    const [done, total] = progress
    return (
      <div className="app">
        <ReviewHeader game={game} onClose={onClose} />
        <div className="reviewLoading">
          <p>gnubg is analysing the game… {total > 0 && `${done} of ${total} decisions`}</p>
          <progress max={total || 1} value={done} />
        </div>
      </div>
    )
  }

  if (!d) {
    return (
      <div className="app">
        <ReviewHeader game={game} onClose={onClose} />
        <p>There were no decisions to review in this game.</p>
      </div>
    )
  }

  const shown = view === 'played' && d.playedPosition ? d.playedPosition : view === 'best' && d.bestPosition ? d.bestPosition : d.position
  const isMove = d.kind === 'move'

  return (
    <div className="app">
      <ReviewHeader game={game} onClose={onClose} />
      <Summary review={review} />

      <div className="reviewBody">
        <div className="reviewBoard">
          <Board
            pos={shown}
            dice={view === 'before' ? (d.dice ?? null) : null}
            usedFlags={[]}
            diceOwner={d.player}
            cube={d.cube}
            sources={new Set()}
            selected={null}
            targets={new Set()}
            onSource={() => {}}
            onTarget={() => {}}
          />

          <div className="verdict">
            <div className="verdictHead">
              <span className={`badge ${d.label}`}>{LABEL_TEXT[d.label]}</span>
              <span>{describe(d)}</span>
            </div>
            {d.label !== 'forced' && d.label !== 'best' && (
              <div>
                Best was <strong>{d.best}</strong>. {d.player === 0 ? 'You' : 'gnubg'} lost {d.loss.toFixed(3)} in equity.
              </div>
            )}
            {isMove && d.label !== 'forced' && (
              <div className="buttons">
                <button className={view === 'before' ? '' : 'secondary'} onClick={() => setView('before')}>
                  Before
                </button>
                <button className={view === 'played' ? '' : 'secondary'} onClick={() => setView('played')}>
                  Move played
                </button>
                {d.label !== 'best' && (
                  <button className={view === 'best' ? '' : 'secondary'} onClick={() => setView('best')}>
                    Best move
                  </button>
                )}
              </div>
            )}
            {d.alternatives.length > 1 && (
              <table className="alts">
                {!isMove && (
                  <thead>
                    <tr>
                      <th>{d.kind === 'cube' ? 'Cube action' : 'Response'}</th>
                      <th className="num">Equity for {d.player === 0 ? 'you' : 'gnubg'}</th>
                    </tr>
                  </thead>
                )}
                <tbody>
                  {d.alternatives.map((a) => (
                    <tr key={a.text} className={a.text === d.played || a.text.startsWith(`${d.played},`) ? 'played' : ''}>
                      <td>{a.text}</td>
                      <td className="num">
                        {isMove ? (a.loss < 0.0005 ? '' : `−${a.loss.toFixed(3)}`) : `${a.equity >= 0 ? '+' : ''}${a.equity.toFixed(3)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="buttons">
            <button className="secondary" onClick={() => go(i - 1)} disabled={i === 0}>
              ← Previous
            </button>
            <button className="secondary" onClick={() => go(i + 1)} disabled={i === decisions.length - 1}>
              Next →
            </button>
            <button className="secondary" onClick={() => nextBad(-1)}>
              Previous error
            </button>
            <button className="secondary" onClick={() => nextBad(1)}>
              Next error
            </button>
          </div>
        </div>

        <ol className="decisionList">
          {decisions.map((x, n) => (
            <li key={x.index} className={n === i ? 'current' : ''} onClick={() => go(n)}>
              <span className={`who p${x.player}`}>{NAMES[x.player]}</span>
              <span className="what">{listText(x)}</span>
              <span className={`badge ${x.label}`}>{LABEL_TEXT[x.label]}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}

function ReviewHeader({ game, onClose }: { game: GameState; onClose: () => void }) {
  return (
    <header>
      <h1>Review: game {game.number}</h1>
      <button className="secondary" onClick={onClose}>
        Back
      </button>
    </header>
  )
}

function Summary({ review }: { review: GameReview }) {
  return (
    <div className="summary">
      {([0, 1] as Player[]).map((p) => {
        const s = review.summary[p]
        return (
          <div key={p} className="summaryRow">
            <strong>{NAMES[p]}</strong>
            {LABEL_ORDER.map((l) => (
              <span key={l} className={`badge ${l}`} title={LABEL_TEXT[l]}>
                {s.counts[l]} {LABEL_TEXT[l].toLowerCase()}
              </span>
            ))}
            <span className="lost">equity lost {s.totalLoss.toFixed(3)}</span>
          </div>
        )
      })}
    </div>
  )
}

function diceText(d: ReviewedDecision) {
  return d.dice ? `${d.dice[0]}-${d.dice[1]}` : ''
}

function describe(d: ReviewedDecision): string {
  const who = d.player === 0 ? 'You' : 'gnubg'
  if (d.kind === 'move') return `${who} rolled ${diceText(d)} and played ${d.played}.`
  if (d.kind === 'cube') return `${who} chose: ${d.played}.`
  return `${who} chose to ${d.played.toLowerCase()} the double.`
}

function listText(d: ReviewedDecision): string {
  if (d.kind === 'move') return `${diceText(d)}: ${d.played}`
  return d.played
}
