// Post-game review screen: step through every decision with gnubg's verdict.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import type { GameState } from '../game/match'
import { explain } from '../game/explain'
import { accuracy, performanceRating, ratingName, reviewGame, type GameReview, type Label, type PlayerSummary, type ReviewedDecision } from '../game/review'
import { savedReview, saveReview } from '../history'
import type { Player } from '../game/rules'
import { Board } from './Board'
import { WinGraph } from './WinGraph'
import { mistakeId } from '../puzzles/mine'
import { shareCode } from '../analysis/codes'
import { other } from '../game/rules'
import { href } from '../nav'
import { Alert, AppBar, Icon } from './ui'

const DEFAULT_NAMES: [string, string] = ['You', 'Monty']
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
  /** Where this game is kept in the saved history, so the review is saved with it. */
  historyId?: string
  /** Shown under the title, e.g. "5-point match, 11 Dec". */
  subtitle?: string
  engineOk?: boolean | null
  /** Player names, you first; the opponent is gnubg unless this says otherwise. */
  names?: [string, string]
  onClose: () => void
}

export function Review({ game, matchLength, historyId, subtitle, engineOk = null, names: NAMES = DEFAULT_NAMES, onClose }: Props) {
  const key = cacheKey(game, matchLength)
  const [review, setReview] = useState<GameReview | null>(() => cache.get(key) ?? (historyId ? savedReview(historyId) : undefined) ?? null)
  const [progress, setProgress] = useState<[number, number]>([0, 0])
  const [error, setError] = useState<string | null>(null)
  const [i, setI] = useState(0)
  const [view, setView] = useState<View>('before')
  const [attempt, setAttempt] = useState(0)
  const listRef = useRef<HTMLOListElement>(null)

  const [rechecking, setRechecking] = useState(false)
  useEffect(() => {
    const have = cache.get(key) ?? (historyId ? savedReview(historyId) : undefined)
    // A review made offline is checked again by Monty once there's a signal; until
    // then the offline one stays on screen.
    const recheck = !!have?.offline
    if (have && (!recheck || !navigator.onLine)) return
    let cancelled = false
    if (recheck) setRechecking(true)
    reviewGame(game, matchLength, undefined, (done, total) => !cancelled && !recheck && setProgress([done, total]))
      .then((r) => {
        if (recheck && r.offline) return // still no Monty: keep what we had
        cache.set(key, r)
        if (historyId) saveReview(historyId, r)
        if (!cancelled) setReview(r)
      })
      .catch((e) => !cancelled && !recheck && setError(String(e.message ?? e)))
      .finally(() => !cancelled && setRechecking(false))
    return () => {
      cancelled = true
    }
  }, [key, game, matchLength, attempt, historyId])

  const decisions = review?.decisions ?? []
  const d: ReviewedDecision | undefined = decisions[i]

  const go = (n: number) => {
    if (n < 0 || n >= decisions.length) return
    setI(n)
    setView('before')
  }
  const findBad = (dir: 1 | -1) => {
    for (let n = i + dir; n >= 0 && n < decisions.length; n += dir) {
      if (decisions[n].player === 0 && BAD.has(decisions[n].label)) return n
    }
    return -1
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

  // phones: swipe the board to step through, and the verdict sits in a panel at the bottom
  const phone = usePhone()
  const [sheetOpen, setSheetOpen] = useState(false)
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null)
  const onSwipeStart = (e: RPointerEvent) => {
    if (e.pointerType === 'mouse') return
    swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
  }
  const onSwipeEnd = (e: RPointerEvent) => {
    const s0 = swipe.current
    swipe.current = null
    if (!s0 || s0.id !== e.pointerId) return
    const dx = e.clientX - s0.x
    const dy = e.clientY - s0.y
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    go(dx < 0 ? i + 1 : i - 1)
  }
  const sheetDrag = useRef<number | null>(null)

  // keep the current decision visible in the list
  useEffect(() => {
    // scroll only the list itself, never the page
    const list = listRef.current
    const row = list?.querySelector<HTMLElement>('.current')
    if (!list || !row) return
    const top = row.offsetTop - list.offsetTop
    if (top < list.scrollTop) list.scrollTop = top - 6
    else if (top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + row.offsetHeight - list.clientHeight + 6
  }, [i])

  const header = (
    <AppBar
      engineOk={engineOk}
      crumbs={
        <>
          <strong>Game {game.number} review</strong>
          {subtitle && <span>{subtitle}</span>}
        </>
      }
      actions={
        <button className="btn ghost sm" onClick={onClose}>
          <Icon name="back" /> Back
        </button>
      }
    />
  )

  if (error) {
    return (
      <div className="shell">
        {header}
        <main className="page">
          <div className="card loadingCard">
            <h2>The review couldn't finish</h2>
            <Alert tone="danger">
              <span>{error}</span>
            </Alert>
            <button
              className="btn primary"
              onClick={() => {
                setError(null)
                setAttempt(attempt + 1)
              }}
            >
              Try again
            </button>
          </div>
        </main>
      </div>
    )
  }

  if (!review) {
    const [done, total] = progress
    return (
      <div className="shell">
        {header}
        <main className="page">
          <div className="card loadingCard">
            <div className="spinner" />
            <h2>Analysing your game</h2>
            <p className="muted" style={{ margin: 0 }}>
              Monty is checking every decision. {total > 0 && `${done} of ${total} done.`}
            </p>
            <div className="progress">
              <span style={{ width: `${total ? (100 * done) / total : 4}%` }} />
            </div>
          </div>
        </main>
      </div>
    )
  }

  if (!d) {
    return (
      <div className="shell">
        {header}
        <main className="page">
          <div className="card loadingCard">
            <h2>Nothing to review</h2>
            <p className="muted">There were no decisions in this game.</p>
            <button className="btn secondary" onClick={onClose}>
              Back
            </button>
          </div>
        </main>
      </div>
    )
  }

  const shown = view === 'played' && d.playedPosition ? d.playedPosition : view === 'best' && d.bestPosition ? d.bestPosition : d.position
  const isMove = d.kind === 'move'
  // the notes call player 1 "gnubg"; in a game against a friend, use their name
  const notes = explain(d).map((n) => (d.player === 1 ? n.replace(/\bMonty would\b/, `${NAMES[1]} would`) : n))
  const prevBad = findBad(-1)
  const nextBad = findBad(1)
  const canCompare = isMove && d.label !== 'forced'

  return (
    <div className="shell">
      {header}
      <main className="page reviewPage">
        <section className="boardCol">
          <div className="boardFrame swipeArea" onPointerDown={onSwipeStart} onPointerUp={onSwipeEnd} onPointerCancel={() => (swipe.current = null)}>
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
              names={NAMES === DEFAULT_NAMES ? undefined : ['YOU', NAMES[1].length > 9 ? NAMES[1].slice(0, 8) + '…' : NAMES[1]]}
            />
          </div>
          <div className="reviewToolbar boardFrame">
            <div className="segmented" role="tablist" aria-label="Board view">
              <button className={view === 'before' ? 'on' : ''} onClick={() => setView('before')}>
                Position
              </button>
              <button className={view === 'played' ? 'on' : ''} onClick={() => setView('played')} disabled={!canCompare}>
                Move played
              </button>
              <button className={view === 'best' ? 'on' : ''} onClick={() => setView('best')} disabled={!canCompare || d.label === 'best'}>
                Best move
              </button>
            </div>
            <div className="stepper">
              <button className="btn secondary sm" onClick={() => go(prevBad)} disabled={prevBad < 0} title="Your previous error">
                Prev error
              </button>
              <button className="btn secondary sm icon" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Previous decision" title="Previous (←)">
                <Icon name="prev" />
              </button>
              <span className="pos">
                {i + 1} / {decisions.length}
              </span>
              <button
                className="btn secondary sm icon"
                onClick={() => go(i + 1)}
                disabled={i === decisions.length - 1}
                aria-label="Next decision"
                title="Next (→)"
              >
                <Icon name="next" />
              </button>
              <button className="btn secondary sm" onClick={() => go(nextBad)} disabled={nextBad < 0} title="Your next error">
                Next error
              </button>
            </div>
          </div>
          {review.offline && (
            <Alert tone="info">
              <span>
                {rechecking
                  ? 'Monty is checking this game again now…'
                  : "This game was checked on your device with no signal, so it's rougher than usual, especially the cube. Monty will check it again when you're back online."}
              </span>
            </Alert>
          )}
          <div className="card boardFrame winGraphCard">
            <WinGraph review={review} game={game} current={i} onPick={go} names={NAMES} />
          </div>
        </section>

        <aside className="reviewSide">
          <Summary review={review} names={NAMES} />

          <div className={`card verdict${phone ? ` sheet${sheetOpen ? ' open' : ''}` : ''}`}>
            {phone && (
              <button
                className="sheetHandle"
                aria-expanded={sheetOpen}
                aria-label={sheetOpen ? 'Hide the explanation' : 'Show the explanation'}
                onClick={() => setSheetOpen((o) => !o)}
                onPointerDown={(e) => (sheetDrag.current = e.clientY)}
                onPointerUp={(e) => {
                  const y0 = sheetDrag.current
                  sheetDrag.current = null
                  if (y0 === null) return
                  if (e.clientY - y0 < -25) setSheetOpen(true)
                  else if (e.clientY - y0 > 25) setSheetOpen(false)
                }}
              >
                <span />
              </button>
            )}
            <div className="verdictHead" onClick={phone ? () => setSheetOpen((o) => !o) : undefined}>
              <span className={`badge ${d.label}`}>{LABEL_TEXT[d.label]}</span>
              <span className="verdictTitle">{describe(d, NAMES)}</span>
              {phone && (
                <span className="sheetPos">
                  {i + 1}/{decisions.length}
                </span>
              )}
            </div>
            {d.label !== 'forced' && d.label !== 'best' && (
              <div className="verdictLoss">
                Best was <strong>{d.best}</strong>. {NAMES[d.player]} lost{' '}
                <strong>{d.loss.toFixed(3)}</strong> equity.
              </div>
            )}
            {notes.length > 0 && (
              <ul className="notes">
                {notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
            <a className="btn ghost sm" href={href({ page: 'analyse', code: analysisCode(d, matchLength) })}>
              <Icon name="chart" /> Open in the analysis board
            </a>
            {historyId && d.player === 0 && d.label !== 'forced' && d.loss >= 0.08 && (
              <a className="btn secondary sm" href={href({ page: 'mine', id: mistakeId(historyId, d.index) })}>
                <Icon name="puzzle" /> Try this position again as a puzzle
              </a>
            )}
            {d.alternatives.length > 1 && (
              <table className="alts">
                <thead>
                  <tr>
                    <th>{isMove ? 'Candidate moves' : d.kind === 'cube' ? 'Cube action' : 'Response'}</th>
                    <th className="num">{isMove ? 'Loss' : `Equity (${d.player === 0 ? 'you' : NAMES[1]})`}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.alternatives.map((a) => {
                    const played = a.text === d.played || a.text.startsWith(`${d.played},`)
                    const zero = isMove && a.loss < 0.0005
                    return (
                      <tr key={a.text} className={played ? 'played' : ''}>
                        <td>
                          {a.text}
                          {played && <span className="playedTag">played</span>}
                        </td>
                        <td className={`num${zero ? ' zero' : ''}`}>
                          {isMove ? (zero ? 'best' : `−${a.loss.toFixed(3)}`) : `${a.equity >= 0 ? '+' : ''}${a.equity.toFixed(3)}`}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>

          <div className="card decisions">
            <div className="cardHead">
              <h2>All decisions</h2>
              <span className="muted">{decisions.length}</span>
            </div>
            <ol className="decisionList" ref={listRef}>
              {decisions.map((x, n) => (
                <li key={x.index} className={n === i ? 'current' : ''} onClick={() => go(n)}>
                  <span className="n">{n + 1}</span>
                  <span className={`who p${x.player}`}>{NAMES[x.player]}</span>
                  <span className="what">{listText(x)}</span>
                  <span className={`badge ${x.label}`}>{LABEL_TEXT[x.label]}</span>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </main>
    </div>
  )
}

/** Phone in portrait: the review uses swipes and a bottom panel. */
function usePhone(): boolean {
  const q = '(max-width: 720px) and (orientation: portrait)'
  const [on, setOn] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches)
  useEffect(() => {
    const m = matchMedia(q)
    const f = () => setOn(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return on
}

const LABEL_VAR: Record<Label, string> = {
  best: 'var(--l-best)',
  good: 'var(--l-good)',
  inaccuracy: 'var(--l-inaccuracy)',
  mistake: 'var(--l-mistake)',
  blunder: 'var(--l-blunder)',
}

function Summary({ review, names: NAMES }: { review: GameReview; names: [string, string] }) {
  return (
    <div className="card summaryCard">
      {([0, 1] as Player[]).map((p) => {
        const s = review.summary[p]
        const total = LABEL_ORDER.reduce((a, l) => a + s.counts[l], 0)
        const pr = performanceRating(s)
        return (
          <div key={p} style={{ display: 'contents' }}>
            {p === 1 && <div className="divider" />}
            <div className="summaryPlayer">
              <div className={`avatar p${p}`} />
              <div>
                <div className="who">{NAMES[p]}</div>
                <div className="rating">{s.decisions ? `${ratingName(pr)} · PR ${pr.toFixed(1)}` : 'No decisions to judge'}</div>
              </div>
              <div className="bigAcc">
                <div className="n">{s.decisions ? accuracy(s).toFixed(1) : '–'}</div>
                <div className="l">Accuracy</div>
              </div>
              {total > 0 && (
                <div className="labelBar">
                  {LABEL_ORDER.map((l) => (s.counts[l] ? <span key={l} style={{ width: `${(100 * s.counts[l]) / total}%`, background: LABEL_VAR[l] }} /> : null))}
                </div>
              )}
              <div className="labelCounts">
                {LABEL_ORDER.map((l) => (
                  <span key={l}>
                    <span className="sw" style={{ background: LABEL_VAR[l] }} />
                    <b>{s.counts[l]}</b> {LABEL_TEXT[l].toLowerCase()}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function AccuracyBadge({ s }: { s: PlayerSummary }) {
  if (s.decisions === 0) return <span className="accuracy">–</span>
  const pr = performanceRating(s)
  return (
    <span className="accuracy" title={`Performance rating ${pr.toFixed(1)} (${ratingName(pr)}): average equity lost per decision x 500. Lower is better.`}>
      <span className="accNum">{accuracy(s).toFixed(1)}</span> accuracy · {ratingName(pr)}
    </span>
  )
}

/** The decision as an analysis-board code, with whoever was deciding (the doubler, for a take) on roll. */
function analysisCode(d: ReviewedDecision, length: number): string {
  const onRoll = d.kind === 'response' ? other(d.player) : d.player
  const flip = onRoll === 1
  const owner = d.cube.owner === -1 ? -1 : flip ? other(d.cube.owner) : d.cube.owner
  return shareCode({
    pos: flip ? [d.position[1], d.position[0]] : d.position,
    dice: d.kind === 'move' ? (d.dice ?? null) : null,
    cube: { value: d.cube.value, owner },
    length,
    score: flip ? [d.score[1], d.score[0]] : d.score,
    crawford: false,
  })
}

function diceText(d: ReviewedDecision) {
  return d.dice ? `${d.dice[0]}-${d.dice[1]}` : ''
}

function describe(d: ReviewedDecision, names: [string, string]): string {
  const who = names[d.player]
  if (d.kind === 'move') return `${who} rolled ${diceText(d)} and played ${d.played}.`
  if (d.kind === 'cube') return `${who} chose: ${d.played}.`
  return `${who} chose to ${d.played.toLowerCase()} the double.`
}

function listText(d: ReviewedDecision): string {
  if (d.kind === 'move') return `${diceText(d)}  ${d.played}`
  return d.played
}
