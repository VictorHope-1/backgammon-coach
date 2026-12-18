// Puzzles section: the hub (rating, daily puzzle, themes), the library of every
// puzzle with its answer, and the solving screen.
import { DailyGoal } from './DailyGoal'
import { useEffect, useMemo, useState } from 'react'
import { InstallHint } from '../components/InstallHint'
import { AppBar, Alert, Icon } from '../components/ui'
import { href, navigate, type Route } from '../nav'
import { explainChecker, explainCubePuzzle, explainTakePuzzle } from './explain'
import { kindName, loadLibrary, themeName, THEME_GROUPS, THEMES, type Puzzle } from './library'
import { matchesFilter, useProgress, type Progress } from './progress'
import { getFilter, PuzzleSolve, startTraining } from './PuzzleSolve'
import { mistakePuzzles, type MistakePuzzle } from './mine'
import { loadHistory } from '../history'

export default function Puzzles({ route }: { route: Route }) {
  const [all, setAll] = useState<Puzzle[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    loadLibrary()
      .then(setAll)
      .catch((e) => setError(String(e.message ?? e)))
  }, [attempt])

  if (error)
    return (
      <div className="shell">
        <AppBar />
        <main className="page">
          <div className="card loadingCard">
            <h2>The puzzles didn't load</h2>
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
  if (!all)
    return (
      <div className="shell">
        <AppBar />
        <main className="page">
          <div className="card loadingCard">
            <div className="spinner" />
            <h2>Loading puzzles</h2>
          </div>
        </main>
      </div>
    )

  if (route.page === 'puzzle') {
    const p = all.find((x) => x.id === route.id)
    if (!p)
      return (
        <div className="shell">
          <AppBar />
          <main className="page">
            <div className="card loadingCard">
              <h2>Puzzle not found</h2>
              <a className="btn primary" href={href({ page: 'puzzles' })}>
                Back to puzzles
              </a>
            </div>
          </main>
        </div>
      )
    return <PuzzleSolve key={p.id} puzzle={p} rated={route.rated} all={all} />
  }
  if (route.page === 'library') return <Library all={all} />
  if (route.page === 'mine') {
    const list = mistakePuzzles(loadHistory())
    const item = route.id ? list.find((x) => x.puzzle.id === route.id) : undefined
    if (item) return <PuzzleSolve key={item.puzzle.id} puzzle={item.puzzle} rated={false} all={all} mine={{ item, list }} />
    return <Mistakes list={list} />
  }
  return <Hub all={all} />
}

const LABEL_NAME: Record<string, string> = { inaccuracy: 'Inaccuracy', mistake: 'Mistake', blunder: 'Blunder' }

/** Your mistakes from reviewed games, to replay as puzzles. */
function Mistakes({ list }: { list: MistakePuzzle[] }) {
  const progress = useProgress()
  const done = progress.mine ?? {}
  const solved = list.filter((x) => done[x.puzzle.id]?.solved).length
  const firstOpen = list.find((x) => !done[x.puzzle.id]?.solved)
  return (
    <div className="shell">
      <AppBar
        crumbs={<strong>Your mistakes</strong>}
        actions={
          <a className="btn ghost sm" href={href({ page: 'puzzles' })}>
            <Icon name="back" /> Puzzles
          </a>
        }
      />
      <main className="page">
        <section className="card hero">
          <div className="eyebrow">From your games</div>
          <h1>Your mistakes</h1>
          <p>
            Every mistake and blunder from the games you've reviewed. Play each position again until you find Monty's answer. These don't
            change your puzzle rating.
          </p>
          {list.length > 0 ? (
            <div className="heroActions">
              {firstOpen ? (
                <a className="btn primary lg" href={href({ page: 'mine', id: firstOpen.puzzle.id })}>
                  <Icon name="puzzle" /> {solved ? 'Carry on' : 'Start'}
                </a>
              ) : (
                <span className="badge won">All solved</span>
              )}
              <span className="muted">
                {solved} of {list.length} solved
              </span>
            </div>
          ) : (
            <div className="empty">
              <strong>Nothing here yet</strong>
              Review a game and any mistakes you made will turn up here.
            </div>
          )}
        </section>
        {list.length > 0 && (
          <section className="card">
            <div className="mineList">
              {list.map((x) => {
                const a = done[x.puzzle.id]
                return (
                  <a key={x.puzzle.id} className="mineRow" href={href({ page: 'mine', id: x.puzzle.id })}>
                    <span className={`badge ${x.label}`}>{LABEL_NAME[x.label] ?? x.label}</span>
                    <span className="mineWhat">
                      <strong>{x.puzzle.kind === 'move' ? `${x.puzzle.dice[0]}-${x.puzzle.dice[1]}: you played ${x.played}` : `You chose ${x.played.toLowerCase()}`}</strong>
                      <small className="muted">
                        vs {x.opponent} · {new Date(x.savedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · cost {x.loss.toFixed(3)}
                      </small>
                    </span>
                    <span className="mineState">{a?.solved ? <span className="badge won">Solved</span> : a ? <span className="muted">Not yet</span> : null}</span>
                  </a>
                )
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  )
}

function MistakesCard() {
  const progress = useProgress()
  const list = useMemo(() => mistakePuzzles(loadHistory()), [])
  const open = list.filter((x) => !progress.mine?.[x.puzzle.id]?.solved).length
  return (
    <section className="card dailyCard">
      <div className="eyebrow">From your games</div>
      <div className="dailyTitle">Your mistakes</div>
      <div className="muted">
        {list.length === 0
          ? "Review a game and your mistakes and blunders turn into puzzles here."
          : open === 0
            ? `You've solved all ${list.length} of them. Nice.`
            : `${open} of your own mistakes to replay until you get them right.`}
      </div>
      <a className="btn secondary block" href={href({ page: 'mine' })}>
        <Icon name="puzzle" /> Replay your mistakes
      </a>
    </section>
  )
}

/** Same puzzle for everyone on a given day. */
function dailyPuzzle(all: Puzzle[]): Puzzle {
  const pool = all.filter((p) => p.rating >= 1200 && p.rating <= 1800)
  const day = Math.floor(Date.now() / 86400000)
  const list = pool.length ? pool : all
  return list[(day * 7919) % list.length]
}

function themeStats(all: Puzzle[], progress: Progress) {
  const counts: Record<string, { total: number; tried: number; solved: number }> = {}
  for (const p of all) {
    for (const t of p.themes) {
      const c = (counts[t] ??= { total: 0, tried: 0, solved: 0 })
      c.total++
      const a = progress.first[p.id]
      if (a) {
        c.tried++
        if (a.ok) c.solved++
      }
    }
  }
  return counts
}

const FILTERS: [string, string][] = [
  ['all', 'All puzzles'],
  ['move', 'Checker play'],
  ['cube', 'Cube decisions'],
]

function Hub({ all }: { all: Puzzle[] }) {
  const progress = useProgress()
  const [filter, setFilterState] = useState(() => (FILTERS.some(([f]) => f === getFilter()) ? getFilter() : 'all'))
  const [msg, setMsg] = useState<string | null>(null)
  const stats = useMemo(() => themeStats(all, progress), [all, progress])
  const tried = Object.keys(progress.first).length
  const solved = Object.values(progress.first).filter((a) => a.ok).length
  const daily = dailyPuzzle(all)
  const dailyDone = progress.first[daily.id]
  const byId = useMemo(() => new Map(all.map((p) => [p.id, p])), [all])
  const moveCount = all.filter((p) => p.kind === 'move').length

  const start = (f: string) => {
    setMsg(null)
    if (!startTraining(all, f)) setMsg("You've done every puzzle in that set. Pick another theme, or practise from the library.")
  }

  return (
    <div className="shell">
      <AppBar />
      <main className="page home">
        <div className="homeMain">
          <InstallHint />
          <section className="card hero puzzleHero">
            <div className="eyebrow">Puzzles</div>
            <h1>Find the best move</h1>
            <p>
              {all.length.toLocaleString()} positions from games Monty played against itself ({moveCount.toLocaleString()} checker plays and{' '}
              {(all.length - moveCount).toLocaleString()} cube decisions). Each has one clear best answer, checked at 3-ply. Get it right and
              your rating goes up. Right or wrong, you'll see why the answer is what it is.
            </p>
            <div className="ratingRow">
              <div className="ratingBig">
                <span className="n">{progress.rating}</span>
                <span className="l">Puzzle rating</span>
              </div>
              <div className="ratingBits">
                <span>
                  <b>{progress.rated}</b> rated
                </span>
                <span>
                  <b>{tried ? Math.round((100 * solved) / tried) : 0}%</b> solved
                </span>
                <span>
                  <Icon name="fire" size={14} /> <b>{progress.streak}</b> streak (best {progress.bestStreak})
                </span>
              </div>
            </div>
            <DailyGoal />
            <div className="segmented filterSeg" role="radiogroup" aria-label="Puzzle type">
              {FILTERS.map(([f, name]) => (
                <button key={f} role="radio" aria-checked={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilterState(f)}>
                  {name}
                </button>
              ))}
            </div>
            <div className="heroActions">
              <button className="btn primary lg" onClick={() => start(filter)}>
                <Icon name="puzzle" /> Solve puzzles
              </button>
              <a className="btn secondary lg" href={href({ page: 'library' })}>
                <Icon name="list" /> Library and answers
              </a>
            </div>
            {msg && <div className="practiceNote">{msg}</div>}
          </section>

          {THEME_GROUPS.map((g) => (
            <section key={g.title} className="card">
              <div className="cardHead">
                <h2>{g.title}</h2>
                <span className="muted">Pick one to practise</span>
              </div>
              <div className="themeGrid">
                {g.themes
                  .filter((t) => stats[t]?.total)
                  .map((t) => {
                    const s = stats[t]
                    return (
                      <button key={t} className="themeCard" onClick={() => start(t)}>
                        <span className="themeName">{themeName(t)}</span>
                        <span className="themeBlurb">{THEMES[t]?.blurb}</span>
                        <span className="themeCount">
                          {s.total.toLocaleString()} puzzles{s.tried ? ` · ${Math.round((100 * s.solved) / s.tried)}% of ${s.tried} solved` : ''}
                        </span>
                        <span className="themeBar">
                          <span style={{ width: `${(100 * s.tried) / s.total}%` }} />
                        </span>
                      </button>
                    )
                  })}
              </div>
            </section>
          ))}
        </div>

        <aside className="hubSide">
          <MistakesCard />
          <section className="card dailyCard">
            <div className="eyebrow">Daily puzzle</div>
            <div className="dailyTitle">{kindName(daily)}</div>
            <div className="muted">Rating {daily.rating}. Everyone gets the same puzzle today.</div>
            <a className="btn primary block" href={href({ page: 'puzzle', id: daily.id, rated: true })}>
              {dailyDone ? (dailyDone.ok ? 'Solved. See it again' : 'Tried. See the answer') : "Solve today's puzzle"}
            </a>
          </section>

          <section className="card">
            <div className="cardHead">
              <h2>Recent puzzles</h2>
              <span className="muted">{progress.recent.length ? `${progress.recent.length} tries` : ''}</span>
            </div>
            {progress.recent.length === 0 ? (
              <div className="empty">
                <strong>No puzzles yet</strong>
                Puzzles you try will show up here.
              </div>
            ) : (
              <ul className="recentList">
                {progress.recent.slice(0, 12).map((a, i) => {
                  const p = byId.get(a.id)
                  return (
                    <li key={`${a.id}-${a.at}-${i}`}>
                      <a href={href({ page: 'puzzle', id: a.id, rated: false })}>
                        <span className={`okDot ${a.ok ? 'ok' : 'bad'}`}>
                          <Icon name={a.ok ? 'check' : 'x'} size={14} />
                        </span>
                        <span className="recentWhat">{p ? kindName(p) : 'Puzzle'}</span>
                        <span className="muted">{p?.rating}</span>
                        <span className={`ratingDelta sm ${a.delta > 0 ? 'up' : a.delta < 0 ? 'down' : ''}`}>
                          {a.delta ? `${a.delta > 0 ? '+' : '−'}${Math.abs(a.delta)}` : 'practice'}
                        </span>
                      </a>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="card howItWorks">
            <div className="eyebrow">How puzzles work</div>
            <ol>
              <li>
                <span className="stepNum">1</span>
                <div>
                  <strong>Solve</strong>
                  <span>Play the roll or make the cube decision. Only your first go at a puzzle counts towards your rating.</span>
                </div>
              </li>
              <li>
                <span className="stepNum">2</span>
                <div>
                  <strong>See why</strong>
                  <span>You get Monty's top moves, how much equity each one gives up, and a short note on why.</span>
                </div>
              </li>
              <li>
                <span className="stepNum">3</span>
                <div>
                  <strong>Keep going</strong>
                  <span>Puzzles are picked near your rating, so they get harder as you improve.</span>
                </div>
              </li>
            </ol>
          </section>
        </aside>
      </main>
    </div>
  )
}

const PAGE = 25

function Library({ all }: { all: Puzzle[] }) {
  const progress = useProgress()
  const [kind, setKind] = useState('all')
  const [theme, setTheme] = useState('any')
  const [status, setStatus] = useState('any')
  const [sort, setSort] = useState('rating')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string | null>(null)

  const list = useMemo(() => {
    const out = all.filter((p) => {
      if (!matchesFilter(p, kind)) return false
      if (theme !== 'any' && !p.themes.includes(theme)) return false
      const a = progress.first[p.id]
      if (status === 'new' && a) return false
      if (status === 'solved' && !a?.ok) return false
      if (status === 'missed' && (!a || a.ok)) return false
      return true
    })
    if (sort === 'rating') out.sort((a, b) => a.rating - b.rating)
    else if (sort === 'hard') out.sort((a, b) => b.rating - a.rating)
    return out
  }, [all, kind, theme, status, sort, progress])

  const pages = Math.max(1, Math.ceil(list.length / PAGE))
  const rows = list.slice(page * PAGE, page * PAGE + PAGE)
  const themesHere = THEME_GROUPS.flatMap((g) => g.themes)

  return (
    <div className="shell">
      <AppBar
        crumbs={<strong>Puzzle library</strong>}
        actions={
          <a className="btn ghost sm" href={href({ page: 'puzzles' })}>
            <Icon name="back" /> Puzzles
          </a>
        }
      />
      <main className="page libraryPage">
        <section className="card">
          <div className="cardHead libraryHead">
            <div>
              <h2>All puzzles and answers</h2>
              <span className="muted">
                {list.length.toLocaleString()} of {all.length.toLocaleString()} puzzles. Puzzles you solve from here don't affect your rating.

              </span>
            </div>
          </div>
          <div className="libraryFilters">
            <label className="field">
              Type
              <select value={kind} onChange={(e) => {
                  setKind(e.target.value)
                  setPage(0)
                }}>
                <option value="all">All</option>
                <option value="move">Checker play</option>
                <option value="cube">Cube decisions</option>
              </select>
            </label>
            <label className="field">
              Theme
              <select value={theme} onChange={(e) => {
                  setTheme(e.target.value)
                  setPage(0)
                }}>
                <option value="any">Any theme</option>
                {themesHere.map((t) => (
                  <option key={t} value={t}>
                    {themeName(t)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Status
              <select value={status} onChange={(e) => {
                  setStatus(e.target.value)
                  setPage(0)
                }}>
                <option value="any">Any</option>
                <option value="new">Not tried</option>
                <option value="solved">Solved</option>
                <option value="missed">Missed</option>
              </select>
            </label>
            <label className="field">
              Order
              <select value={sort} onChange={(e) => {
                  setSort(e.target.value)
                  setPage(0)
                }}>
                <option value="rating">Easiest first</option>
                <option value="hard">Hardest first</option>
                <option value="id">By number</option>
              </select>
            </label>
          </div>
          <ul className="libraryList">
            {rows.map((p) => {
              const a = progress.first[p.id]
              const isOpen = open === p.id
              return (
                <li key={p.id} className={isOpen ? 'open' : ''}>
                  <div className="libRow">
                    <span className="libRating">{p.rating}</span>
                    <span className="libKind">
                      {kindName(p)}
                      <span className="muted">
                        {' '}
                        · {p.kind === 'move' ? `${p.dice[0]}-${p.dice[1]}` : p.match.length ? `${p.match.length}-pt match` : 'money'}
                      </span>
                    </span>
                    <span className="libThemes">{themeName(p.themes[0])}</span>
                    <span className="libStatus">{a ? <span className={`badge dot ${a.ok ? 'won' : 'lost'}`}>{a.ok ? 'Solved' : 'Missed'}</span> : null}</span>
                    <span className="libActions">
                      <button className="btn ghost sm" onClick={() => setOpen(isOpen ? null : p.id)} aria-expanded={isOpen}>
                        {isOpen ? 'Hide answer' : 'Answer'}
                      </button>
                      <a className="btn secondary sm" href={href({ page: 'puzzle', id: p.id, rated: false })}>
                        Solve
                      </a>
                    </span>
                  </div>
                  {isOpen && <LibraryAnswer p={p} />}
                </li>
              )
            })}
          </ul>
          <div className="pager">
            <button className="btn secondary sm icon" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page">
              <Icon name="prev" />
            </button>
            <span className="muted tabular">
              Page {page + 1} of {pages}
            </span>
            <button className="btn secondary sm icon" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label="Next page">
              <Icon name="next" />
            </button>
          </div>
        </section>
      </main>
    </div>
  )
}

function LibraryAnswer({ p }: { p: Puzzle }) {
  const notes =
    p.kind === 'move' ? (p.moves[1] ? explainChecker(p, p.moves[1], p.moves[1].text) : []) : p.kind === 'cube' ? explainCubePuzzle(p) : explainTakePuzzle(p)
  const answer =
    p.kind === 'move'
      ? p.moves[0].text
      : p.answer === 'double'
        ? p.cube.owner === -1
          ? 'Double'
          : 'Redouble'
        : p.answer === 'nodouble'
          ? p.cube.owner === -1
            ? 'No double'
            : 'No redouble'
          : p.answer === 'take'
            ? 'Take'
            : 'Pass'
  return (
    <div className="libAnswer">
      <div>
        <span className="eyebrow">Answer</span> <strong className="mono">{answer}</strong>
        {p.kind === 'move' && p.moves[1] && (
          <span className="muted">
            {' '}
            (next best {p.moves[1].text}, −{p.moves[1].loss.toFixed(3)})
          </span>
        )}
        {p.kind !== 'move' && <span className="muted"> (Monty: {p.verdict})</span>}
      </div>
      <ul className="notes">
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      <button className="btn ghost sm" onClick={() => navigate({ page: 'puzzle', id: p.id, rated: false })}>
        See it on the board <Icon name="next" />
      </button>
    </div>
  )
}
