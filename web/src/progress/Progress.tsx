// Progress: how your play is going over time (accuracy, puzzle rating, results against
// each opponent) and the coaching report on what to work on next.
import { useEffect, useMemo, useState } from 'react'
import { AccuracyBadge } from '../components/Review'
import { AppBar, Icon } from '../components/ui'
import { accuracy, combineSummaries, ratingName } from '../game/review'
import { historyByMatch, loadHistory, type HistoryMatch } from '../history'
import { LEVELS, levelInfo } from '../levels'
import { personaInfo } from '../personas'
import { href } from '../nav'
import { loadLibrary, themeName, type Puzzle } from '../puzzles/library'
import { ratingHistory, useProgress } from '../puzzles/progress'
import { startTraining } from '../puzzles/PuzzleSolve'
import { buildReport, areaPr } from './coaching'
import { LineChart, runningAverage } from './LineChart'
import './progress.css'

const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

export default function Progress() {
  const progress = useProgress()
  const [library, setLibrary] = useState<Puzzle[] | null>(null)
  useEffect(() => {
    loadLibrary().then(setLibrary).catch(() => {})
  }, [])
  const history = useMemo(() => loadHistory(), [])
  const matches = useMemo(() => historyByMatch(history), [history])
  const report = useMemo(() => buildReport(history, progress, library ?? undefined), [history, progress, library])

  const reviewed = history.filter((h) => h.review && h.review.summary[0].decisions > 0).sort((a, b) => a.savedAt - b.savedAt)
  const accPoints = reviewed.map((h) => ({
    y: accuracy(h.review!.summary[0]),
    label: `${day(h.savedAt)}, game ${h.number} vs ${h.opponent ?? opponentName(h.botLevel, h.persona)}`,
  }))
  const recent = reviewed.slice(-10).map((h) => h.review!.summary[0])
  const earlier = reviewed.slice(0, -10).map((h) => h.review!.summary[0])
  const recentAcc = recent.length ? accuracy(combineSummaries(recent)) : null
  const earlierAcc = earlier.length ? accuracy(combineSummaries(earlier)) : null

  const ratingPts = ratingHistory(progress).map(([at, r]) => ({ y: r, label: day(at) }))
  const ratingTicks = ratingPts.length ? niceTicks(Math.min(...ratingPts.map((p) => p.y)), Math.max(...ratingPts.map((p) => p.y))) : []

  const train = (theme: string) => {
    if (library) startTraining(library, theme)
  }

  return (
    <div className="shell">
      <AppBar />
      <main className="page progressPage">
        <section className="stats">
          <div className="card stat">
            <div className="eyebrow">Games reviewed</div>
            <div className="value">{report.games}</div>
            <div className="sub">{report.decisions} of your decisions checked</div>
          </div>
          <div className="card stat">
            <div className="eyebrow">Last 10 games</div>
            <div className="value">{recentAcc !== null ? recentAcc.toFixed(1) : '–'}</div>
            <div className="sub">
              {recentAcc !== null && earlierAcc !== null
                ? `${recentAcc >= earlierAcc ? 'Up' : 'Down'} from ${earlierAcc.toFixed(1)} before that`
                : 'accuracy'}
            </div>
          </div>
          <div className="card stat">
            <div className="eyebrow">Error rating</div>
            <div className="value">{report.decisions ? report.pr.toFixed(1) : '–'}</div>
            <div className="sub">{report.decisions ? ratingName(report.pr) : 'Lower is better'}</div>
          </div>
          <div className="card stat">
            <div className="eyebrow">Puzzle rating</div>
            <div className="value">{progress.rating}</div>
            <div className="sub">best streak {progress.bestStreak}</div>
          </div>
        </section>

        <section className="card coachCard">
          <div className="cardHead">
            <h2>What to work on</h2>
            <span className="muted">From your reviewed games</span>
          </div>
          {report.decisions < 30 ? (
            <div className="empty">
              <strong>Not enough games yet</strong>
              Review a few more games ({report.decisions} decisions so far, 30 needed) and this will show the kinds of position that cost you most.
            </div>
          ) : report.weakSpots.length === 0 ? (
            <div className="empty">
              <strong>No weak spots stand out</strong>
              Your errors are spread evenly. Keep playing and reviewing, and solve puzzles near your rating.
            </div>
          ) : (
            <ol className="weakList">
              {report.weakSpots.map((w, i) => (
                <li key={w.key}>
                  <span className="stepNum">{i + 1}</span>
                  <div>
                    <strong>{w.title}</strong>
                    <span className="muted">{w.detail}</span>
                    <button className="btn secondary sm" disabled={!library} onClick={() => train(w.theme)}>
                      <Icon name="puzzle" /> Practise {themeName(w.theme).toLowerCase()} puzzles
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
          {report.strengths.length > 0 && (
            <p className="strengths">
              <strong>Going well:</strong> {report.strengths.map((a) => a.name.toLowerCase()).join(', ')}.
            </p>
          )}
          {report.areas.length > 0 && (
            <div className="tableScroll">
              <table className="alts areaTable">
                <thead>
                  <tr>
                    <th>Kind of position</th>
                    <th className="num">Decisions</th>
                    <th className="num">Mistakes</th>
                    <th className="num">Error rating</th>
                  </tr>
                </thead>
                <tbody>
                  {report.areas
                    .filter((a) => a.decisions >= 3)
                    .map((a) => (
                      <tr key={a.key}>
                        <td>{a.name}</td>
                        <td className="num">{a.decisions}</td>
                        <td className="num">{a.errors}</td>
                        <td className="num">
                          <span className="prBar" style={{ width: `${Math.min(100, areaPr(a) * 2.5)}%` }} />
                          {areaPr(a).toFixed(1)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
          {report.puzzleThemes.filter((p) => p.tried >= 5).length > 0 && (
            <>
              <div className="eyebrow" style={{ marginTop: 16 }}>
                Puzzles by theme
              </div>
              <div className="themeRates">
                {report.puzzleThemes
                  .filter((p) => p.tried >= 5)
                  .slice(0, 8)
                  .map((p) => (
                    <button key={p.theme} className="themeRate" onClick={() => train(p.theme)} disabled={!library}>
                      <span>{themeName(p.theme)}</span>
                      <span className="muted tabular">
                        {Math.round((100 * p.solved) / p.tried)}% of {p.tried}
                      </span>
                    </button>
                  ))}
              </div>
            </>
          )}
        </section>

        <div className="progressGrid">
          <section className="card">
            <div className="cardHead">
              <h2>Accuracy per game</h2>
              <span className="muted">Line: average of the last 5</span>
            </div>
            {accPoints.length ? (
              <LineChart
                points={accPoints}
                trend={runningAverage(accPoints.map((p) => p.y))}
                yMin={0}
                yMax={100}
                ticks={[0, 25, 50, 75, 100]}
                format={(v) => v.toFixed(0)}
                ariaLabel="Your accuracy in each reviewed game"
              />
            ) : (
              <div className="empty">Review a game to start your chart.</div>
            )}
          </section>

          <section className="card">
            <div className="cardHead">
              <h2>Puzzle rating</h2>
              <span className="muted">{progress.rated} rated puzzles</span>
            </div>
            {ratingPts.length > 1 ? (
              <LineChart points={ratingPts} ticks={ratingTicks} yMin={ratingTicks[0]} yMax={ratingTicks.at(-1)} format={(v) => v.toFixed(0)} ariaLabel="Your puzzle rating over time" />
            ) : (
              <div className="empty">
                Solve some <a href={href({ page: 'puzzles' })}>rated puzzles</a> to start your chart.
              </div>
            )}
          </section>
        </div>

        <section className="card">
          <div className="cardHead">
            <h2>Results by opponent</h2>
          </div>
          <OpponentTable matches={matches} />
        </section>
      </main>
    </div>
  )
}

function opponentName(level?: string, persona?: string): string {
  if (persona) return personaInfo(persona)?.name ?? 'Monty'
  return `Monty (${levelInfo(level as never).name})`
}

function OpponentTable({ matches }: { matches: HistoryMatch[] }) {
  const rows = new Map<string, { name: string; won: number; lost: number; other: number; list: HistoryMatch[] }>()
  const keyOf = (m: HistoryMatch) => (m.opponent ? `f:${m.opponent}` : m.persona ? `p:${m.persona}` : `l:${m.botLevel ?? 'expert'}`)
  // Monty's levels first, in order, then characters and friends
  for (const l of LEVELS) rows.set(`l:${l.id}`, { name: `Monty, ${l.name}`, won: 0, lost: 0, other: 0, list: [] })
  for (const m of matches) {
    const k = keyOf(m)
    const r = rows.get(k) ?? { name: m.opponent ?? opponentName(undefined, m.persona), won: 0, lost: 0, other: 0, list: [] }
    if (!m.abandoned && m.score[0] >= m.matchLength) r.won++
    else if (!m.abandoned && m.score[1] >= m.matchLength) r.lost++
    else r.other++
    r.list.push(m)
    rows.set(k, r)
  }
  const shown = [...rows.values()].filter((r) => r.list.length > 0)
  if (shown.length === 0) return <div className="empty">Play a match and your results will show up here.</div>
  return (
    <div className="tableScroll">
      <table className="alts oppTable">
        <thead>
          <tr>
            <th>Opponent</th>
            <th className="num">Won</th>
            <th className="num">Lost</th>
            <th className="num">Unfinished</th>
            <th>Your accuracy</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => {
            const s = combineSummaries(r.list.filter((m) => m.reviewed > 0).map((m) => m.summary[0]))
            return (
              <tr key={r.name}>
                <td>{r.name}</td>
                <td className="num">{r.won}</td>
                <td className="num">{r.lost}</td>
                <td className="num">{r.other}</td>
                <td>{s.decisions ? <AccuracyBadge s={s} /> : <span className="muted">Not reviewed</span>}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function niceTicks(lo: number, hi: number): number[] {
  const step = hi - lo > 400 ? 200 : hi - lo > 150 ? 100 : 50
  const a = Math.floor((lo - 10) / step) * step
  const b = Math.ceil((hi + 10) / step) * step
  const out = []
  for (let v = a; v <= b; v += step) out.push(v)
  return out
}

