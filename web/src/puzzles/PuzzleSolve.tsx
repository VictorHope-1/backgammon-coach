// Solving one puzzle, chess.com-style: make your move (or cube decision), get an
// instant verdict with gnubg's ranking, the explanation and your rating change.
import { useEffect, useMemo, useState } from 'react'
import { Board } from '../components/Board'
import { AppBar, Icon } from '../components/ui'
import { pipCount, positionKey, stepsToText, type Position } from '../game/rules'
import { href, navigate } from '../nav'
import { useMoveInput } from '../useMoveInput'
import { explainChecker, explainCubePuzzle, explainTakePuzzle } from './explain'
import { kindName, themeName, THEMES, type CubeAnswer, type CubePuzzle, type MovePuzzle, type Puzzle, type PuzzleMove } from './library'
import { getProgress, pickNext, recordAttempt, recordMistake, useProgress } from './progress'
import type { MistakePuzzle } from './mine'

const FILTER_KEY = 'bg-coach-puzzle-filter'
export const getFilter = () => sessionStorage.getItem(FILTER_KEY) ?? 'all'
export const setFilter = (f: string) => sessionStorage.setItem(FILTER_KEY, f)

/** Start (or continue) rated solving with the given filter. */
export function startTraining(all: Puzzle[], filter: string, exclude?: string): boolean {
  setFilter(filter)
  const next = pickNext(all, filter, exclude)
  if (!next) return false
  navigate({ page: 'puzzle', id: next.id, rated: true })
  return true
}

interface Result {
  ok: boolean
  delta: number
  /** What you answered. */
  answer: string
  /** For checker plays: your move, matched to gnubg's list when it's there. */
  yourMove?: PuzzleMove | { position: Position; text: string }
  /** Practice attempt (not rated). */
  practice: boolean
  revealed?: boolean
}

type View = 'start' | 'yours' | 'best'

/** `mine`: this puzzle is one of your own mistakes (and the rest of them, for "next"). */
export function PuzzleSolve({ puzzle, rated, all, mine }: { puzzle: Puzzle; rated: boolean; all: Puzzle[]; mine?: { item: MistakePuzzle; list: MistakePuzzle[] } }) {
  const progress = useProgress()
  const [result, setResult] = useState<Result | null>(null)
  const [view, setView] = useState<View>('start')
  const [hint, setHint] = useState(false)
  const [noMore, setNoMore] = useState(false)
  const solving = !result
  const isMove = puzzle.kind === 'move'
  const seenBefore = !!getProgress().first[puzzle.id]
  const willRate = rated && !seenBefore

  const input = useMoveInput(puzzle.position, isMove ? puzzle.dice : null, solving && isMove)

  useEffect(() => {
    setResult(null)
    setView('start')
    setHint(false)
    input.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puzzle.id])

  const finish = (ok: boolean, answer: string, extra: Partial<Result> = {}) => {
    if (mine) recordMistake(puzzle.id, ok && !extra.revealed)
    const delta = mine ? 0 : recordAttempt(puzzle, ok, rated, answer)
    setResult({ ok, delta, answer, practice: !willRate, ...extra })
    setView(isMove ? 'yours' : 'start')
  }

  const submitMove = () => {
    const p = puzzle as MovePuzzle
    const play = input.play
    if (!play) return
    const key = positionKey(play.position)
    const found = p.moves.find((m) => positionKey(m.position) === key)
    const text = found?.text ?? stepsToText(play.steps)
    finish(found === p.moves[0], text, { yourMove: found ?? { position: play.position, text } })
  }

  const submitCube = (a: CubeAnswer) => {
    const p = puzzle as CubePuzzle
    finish(a === p.answer, answerText(a, p))
  }

  const reveal = () => {
    finish(false, 'Showed the solution', { revealed: true })
    setView(isMove ? 'best' : 'start')
  }

  const next = () => {
    if (mine) {
      const done = getProgress().mine ?? {}
      const i = mine.list.findIndex((x) => x.puzzle.id === puzzle.id)
      const after = [...mine.list.slice(i + 1), ...mine.list.slice(0, i)].find((x) => !done[x.puzzle.id]?.solved)
      if (after) navigate({ page: 'mine', id: after.puzzle.id })
      else navigate({ page: 'mine' })
    } else if (rated) {
      if (!startTraining(all, getFilter(), puzzle.id)) setNoMore(true)
    } else navigate({ page: 'library' })
  }

  const retry = () => {
    setResult(null)
    setView('start')
    input.reset()
  }

  const shown: Position =
    solving && isMove
      ? (input.shownPos ?? puzzle.position)
      : view === 'yours' && result?.yourMove
        ? result.yourMove.position
        : view === 'best' && isMove
          ? (puzzle as MovePuzzle).moves[0].position
          : puzzle.position

  const header = (
    <AppBar
      crumbs={
        <>
          <strong>{mine ? 'Your mistake' : rated ? 'Rated puzzle' : 'Practice puzzle'}</strong>
          {!mine && <span>#{puzzle.id}</span>}
        </>
      }
      actions={
        <a className="btn ghost sm" href={href(mine ? { page: 'mine' } : rated ? { page: 'puzzles' } : { page: 'library' })}>
          <Icon name="back" /> {mine ? 'Your mistakes' : rated ? 'Puzzles' : 'Library'}
        </a>
      }
    />
  )

  return (
    <div className="shell">
      {header}
      <main className="page play puzzlePage">
        <section className="boardCol">
          <div className="boardFrame">
            <Board
              pos={shown}
              dice={isMove && (solving || view === 'start') ? (puzzle as MovePuzzle).dice : null}
              usedFlags={solving ? input.usedFlags : []}
              diceOwner={0}
              cube={puzzle.kind === 'take' && solving ? { value: puzzle.cube.value * 2, owner: -1 } : puzzle.cube}
              sources={solving ? input.sources : new Set()}
              selected={solving ? input.selected : null}
              targets={solving ? input.targets : new Set()}
              onSource={input.onSource}
              onTarget={input.onTarget}
              names={['YOU', 'OPP']}
            />
          </div>
          {!solving && isMove && (
            <div className="reviewToolbar boardFrame">
              <div className="segmented" role="tablist" aria-label="Board view">
                <button className={view === 'start' ? 'on' : ''} onClick={() => setView('start')}>
                  Puzzle
                </button>
                <button className={view === 'yours' ? 'on' : ''} onClick={() => setView('yours')} disabled={!result?.yourMove}>
                  Your move
                </button>
                <button className={view === 'best' ? 'on' : ''} onClick={() => setView('best')}>
                  Best move
                </button>
              </div>
            </div>
          )}
        </section>

        <aside className="sidebar">
          <div className="card puzzleHead">
            <div className="puzzleHeadTop">
              <span className="eyebrow">{kindName(puzzle)}</span>
              <span className="puzzleRating" title="Your puzzle rating">
                <Icon name="puzzle" size={14} /> {progress.rating}
                {progress.streak >= 2 && (
                  <span className="streak" title="Current streak">
                    <Icon name="fire" size={14} /> {progress.streak}
                  </span>
                )}
              </span>
            </div>
            <div className="puzzlePrompt">{prompt(puzzle)}</div>
            <div className="puzzleMeta">
              <span>
                You {pipCount(puzzle.position[0])} pips · Opponent {pipCount(puzzle.position[1])} pips
              </span>
              {puzzle.match.length > 0 && (
                <span>
                  {puzzle.match.length}-point match · score {puzzle.match.score[0]}–{puzzle.match.score[1]} (you–opp)
                </span>
              )}
              {puzzle.cube.value > 1 && <span>Cube at {puzzle.cube.value}, {puzzle.cube.owner === 0 ? 'yours' : puzzle.cube.owner === 1 ? "opponent's" : 'centred'}</span>}
            </div>
            {mine && (
              <div className="practiceNote">
                From your game against {mine.item.opponent}. You played {mine.item.played} here. Can you find what Monty would do?
              </div>
            )}
            {!mine && !willRate && solving && <div className="practiceNote">{seenBefore ? "Practice: you've tried this puzzle before, so it's not rated." : 'Practice from the library: not rated.'}</div>}
          </div>

          {solving ? (
            <div className="card control">
              {isMove && (
                <>
                  <div className="statusHint" style={{ marginTop: 0 }}>
                    Tap a highlighted checker, then tap where you want it to go. Play the whole roll, then check your move.
                  </div>
                  {input.partial.length > 0 && <div className="moveText">{stepsToText(input.partial)}</div>}
                  <div className="btnRow">
                    <button className="btn primary lg" disabled={!input.complete} onClick={submitMove}>
                      <Icon name="check" /> Check move
                    </button>
                    <button className="btn secondary lg" disabled={input.partial.length === 0} onClick={input.reset}>
                      Undo
                    </button>
                  </div>
                </>
              )}
              {puzzle.kind === 'cube' && (
                <div className="btnRow">
                  <button className="btn primary lg" onClick={() => submitCube('double')}>
                    {puzzle.cube.owner === -1 ? 'Double' : 'Redouble'}
                  </button>
                  <button className="btn secondary lg" onClick={() => submitCube('nodouble')}>
                    {puzzle.cube.owner === -1 ? 'No double' : 'No redouble'}
                  </button>
                </div>
              )}
              {puzzle.kind === 'take' && (
                <div className="btnRow">
                  <button className="btn primary lg" onClick={() => submitCube('take')}>
                    Take
                  </button>
                  <button className="btn secondary lg" onClick={() => submitCube('pass')}>
                    Pass
                  </button>
                </div>
              )}
              <div className="solveTools">
                {isMove && !hint && (
                  <button className="btn ghost sm" onClick={() => setHint(true)}>
                    <Icon name="bulb" /> Hint
                  </button>
                )}
                {hint && isMove && <span className="hintText">Theme: {themeName(puzzle.themes[0])}. {THEMES[puzzle.themes[0]]?.blurb}</span>}
                <button className="btn ghost sm" onClick={reveal}>
                  Show solution
                </button>
              </div>
            </div>
          ) : (
            <Answer puzzle={puzzle} result={result!} onNext={next} onRetry={retry} rated={rated || !!mine} noMore={noMore} mine={!!mine} />
          )}
        </aside>
      </main>
    </div>
  )
}

function prompt(p: Puzzle): string {
  if (p.kind === 'move') return `You rolled ${p.dice[0]}-${p.dice[1]}. Find the best move.`
  const re = p.cube.owner !== -1
  if (p.kind === 'cube') return `You're on roll. Should you ${re ? 'redouble' : 'double'}?`
  return `Your opponent ${re ? 'redoubles' : 'doubles'} to ${p.cube.value * 2}. Take or pass?`
}

function answerText(a: CubeAnswer, p: Puzzle): string {
  const re = p.cube.owner !== -1
  if (a === 'double') return re ? 'Redouble' : 'Double'
  if (a === 'nodouble') return re ? 'No redouble' : 'No double'
  return a === 'take' ? 'Take' : 'Pass'
}

function Answer({ puzzle, result, onNext, onRetry, rated, noMore, mine }: { puzzle: Puzzle; result: Result; onNext: () => void; onRetry: () => void; rated: boolean; noMore: boolean; mine?: boolean }) {
  const isMove = puzzle.kind === 'move'
  const best = isMove ? puzzle.moves[0].text : answerText(puzzle.answer, puzzle)
  const notes = useMemo(() => {
    if (puzzle.kind === 'move') {
      const ym = result.yourMove
      if (!result.ok && ym && !result.revealed) return explainChecker(puzzle, ym, 'yours')
      const second = puzzle.moves[1]
      return second ? explainChecker(puzzle, second, second.text) : []
    }
    return puzzle.kind === 'cube' ? explainCubePuzzle(puzzle) : explainTakePuzzle(puzzle)
  }, [puzzle, result])
  const tipTheme = puzzle.themes.find((t) => THEMES[t]) ?? puzzle.themes[0]
  const tip = THEMES[tipTheme]?.tip
  const yourLoss = isMove && result.yourMove && 'loss' in result.yourMove ? result.yourMove.loss : null
  const lastLoss = isMove ? puzzle.moves.at(-1)!.loss : 0

  return (
    <div className={`card verdict answerCard ${result.ok ? 'ok' : 'bad'}`}>
      <div className="resultBanner">
        <span className="resultIcon">
          <Icon name={result.ok ? 'check' : 'x'} size={22} />
        </span>
        <div>
          <div className="resultTitle">{result.revealed ? 'Solution' : result.ok ? 'Correct' : 'Not quite'}</div>
          <div className="resultSub">
            {result.ok ? `${best} is what Monty plays.` : result.revealed ? `Monty plays ${best}.` : `You went for ${result.answer}. The best is ${best}.`}
          </div>
        </div>
        {!result.practice && !mine && (
          <span className={`ratingDelta ${result.delta >= 0 ? 'up' : 'down'}`}>
            {result.delta >= 0 ? '+' : '−'}
            {Math.abs(result.delta)}
          </span>
        )}
      </div>

      {!result.ok && isMove && !result.revealed && (
        <div className="verdictLoss">
          {yourLoss !== null ? (
            <>
              Your move gives up <strong>{yourLoss.toFixed(3)}</strong> equity compared with the best.
            </>
          ) : (
            <>
              Your move isn't in Monty's top {puzzle.moves.length}, so it gives up more than <strong>{lastLoss.toFixed(3)}</strong> equity.
            </>
          )}
        </div>
      )}

      {notes.length > 0 && (
        <ul className="notes">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}

      {puzzle.kind === 'move' ? (
        <table className="alts">
          <thead>
            <tr>
              <th>Monty's top moves</th>
              <th className="num">Win</th>
              <th className="num">Loss</th>
            </tr>
          </thead>
          <tbody>
            {puzzle.moves.map((m) => {
              const yours = result.yourMove && 'loss' in result.yourMove && result.yourMove.text === m.text
              const zero = m.loss < 0.0005
              return (
                <tr key={m.text} className={yours ? 'played' : ''}>
                  <td>
                    {m.text}
                    {yours && <span className="playedTag">you</span>}
                  </td>
                  <td className="num winCol">{m.probs.length ? `${Math.round(m.probs[0] * 100)}%` : '–'}</td>
                  <td className={`num${zero ? ' zero' : ''}`}>{zero ? 'best' : `−${m.loss.toFixed(3)}`}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      ) : (
        <CubeTable p={puzzle} noDoubleRow={!(mine && puzzle.kind === 'take')} />
      )}

      {tip && (
        <div className="tip">
          <span className="eyebrow">Key idea · {themeName(tipTheme)}</span>
          <p>{tip}</p>
        </div>
      )}

      <div className="themeTags">
        {!mine && <span className="muted">Puzzle rating {puzzle.rating}</span>}
        {puzzle.themes.map((t) => (
          <span key={t} className="badge neutral">
            {themeName(t)}
          </span>
        ))}
      </div>

      {noMore && <div className="practiceNote">You've done every puzzle in this set. Pick another theme on the puzzles page.
</div>}
      <div className="btnRow">
        <button className="btn primary lg" onClick={onNext} disabled={noMore}>
          {mine ? 'Next mistake' : rated ? 'Next puzzle' : 'Back to library'} <Icon name="next" />
        </button>
        {!result.ok && (
          <button className="btn secondary lg" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  )
}

export function CubeTable({ p, noDoubleRow = true }: { p: CubePuzzle; noDoubleRow?: boolean }) {
  const re = p.cube.owner !== -1
  const rows: [string, number][] = [
    ...(noDoubleRow ? [[re ? 'No redouble' : 'No double', p.eval.noDouble] as [string, number]] : []),
    [`${re ? 'Redouble' : 'Double'}, take`, p.eval.doubleTake],
    [`${re ? 'Redouble' : 'Double'}, pass`, p.eval.doublePass],
  ]
  const best = noDoubleRow ? Math.max(p.eval.noDouble, Math.min(p.eval.doubleTake, p.eval.doublePass)) : Math.min(p.eval.doubleTake, p.eval.doublePass)
  return (
    <>
      <table className="alts">
        <thead>
          <tr>
            <th>Cube action</th>
            <th className="num">Equity (doubler)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, v]) => (
            <tr key={name}>
              <td>{name}</td>
              <td className={`num${Math.abs(v - best) < 0.0005 ? ' zero' : ''}`}>
                {v >= 0 ? '+' : '−'}
                {Math.abs(v).toFixed(3)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="verdictLoss">
        Monty's verdict: <strong>{p.verdict}</strong>
      </div>
    </>
  )
}
