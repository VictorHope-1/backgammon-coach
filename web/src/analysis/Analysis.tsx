// Analysis board: set up any position (or paste a gnubg Position ID or an XGID) and
// ask Monty for the best move or the right cube decision. Every position has a link
// you can send to a friend.
import { useEffect, useMemo, useState } from 'react'
import { Board } from '../components/Board'
import { AppBar, Alert, Icon } from '../components/ui'
import { context, cubeFor, movesFor, type CubeEval, type EngineMove } from '../engine'
import type { Dice } from '../game/match'
import { borneOff, initialPosition, legalSequences, pipCount, type Position } from '../game/rules'
import { href } from '../nav'
import { parseAny, parseShareCode, positionId, shareCode, toXgid, valid, type Setup } from './codes'
import './analysis.css'

const fresh = (): Setup => ({ pos: initialPosition(), dice: [3, 1], cube: { value: 1, owner: -1 }, length: 0, score: [0, 0], crawford: false })
const LENGTHS = [0, 1, 3, 5, 7, 9, 11, 13, 15]
const CUBES = [1, 2, 4, 8, 16, 32, 64]
type Brush = 0 | 1 | 'erase'

function clonePos(p: Position): Position {
  return [p[0].slice(), p[1].slice()]
}

/** Swap who is on roll: the other side becomes the bottom player. */
export function swapSides(s: Setup): Setup {
  return {
    ...s,
    pos: [s.pos[1].slice(), s.pos[0].slice()],
    score: [s.score[1], s.score[0]],
    cube: { value: s.cube.value, owner: s.cube.owner === -1 ? -1 : s.cube.owner === 0 ? 1 : 0 },
  }
}

/** Tap on point `n` (1-24 in the bottom player's numbering, 25 = bar, 0 = off) with `brush`. */
export function editPoint(pos: Position, n: number, brush: Brush): Position {
  const p = clonePos(pos)
  if (n === 0) return p // the tray counts itself: whatever isn't on the board is off
  if (brush === 'erase') {
    if (n === 25) {
      if (p[0][24]) p[0][24]--
      else if (p[1][24]) p[1][24]--
      return p
    }
    if (p[0][n - 1]) p[0][n - 1]--
    else if (p[1][24 - n]) p[1][24 - n]--
    return p
  }
  const me = brush
  const them = brush === 0 ? 1 : 0
  const idx = n === 25 ? 24 : me === 0 ? n - 1 : 24 - n
  if (n !== 25) {
    const theirIdx = them === 0 ? n - 1 : 24 - n
    p[them][theirIdx] = 0 // a point holds one colour
  }
  if (p[me].reduce((a, b) => a + b, 0) >= 15) return p
  p[me][idx]++
  return p
}

export default function Analysis({ code }: { code?: string }) {
  const [setup, setSetup] = useState<Setup>(() => (code && parseShareCode(code)) || fresh())
  const [brush, setBrush] = useState<Brush>(0)
  const [editing, setEditing] = useState(!code)
  const [paste, setPaste] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [moves, setMoves] = useState<EngineMove[] | null>(null)
  const [cube, setCube] = useState<CubeEval | null>(null)
  const [preview, setPreview] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)

  // keep the address in step, so the page can be bookmarked or shared
  const link = useMemo(() => `${location.origin}/${href({ page: 'analyse', code: shareCode(setup) })}`, [setup])
  useEffect(() => {
    history.replaceState(null, '', href({ page: 'analyse', code: shareCode(setup) }))
  }, [setup])

  const change = (s: Setup) => {
    setSetup(s)
    setMoves(null)
    setCube(null)
    setPreview(null)
    setError(null)
  }

  const legalCount = useMemo(() => (setup.dice ? legalSequences(setup.pos, 0, setup.dice).length : 0), [setup])

  const analyse = async () => {
    if (!valid(setup.pos)) return setError('That position has checkers of both colours on the same point.')
    setBusy(true)
    setError(null)
    setPreview(null)
    try {
      const ctx = context(setup.pos, setup.cube, setup.score, setup.length, setup.crawford, 0)
      if (setup.dice) {
        setCube(null)
        setMoves(await movesFor(ctx, setup.dice, 2))
      } else {
        setMoves(null)
        setCube(await cubeFor(ctx, 2))
      }
      setEditing(false)
    } catch (e) {
      setError(`Monty couldn't look at this position: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  // analyse straight away when opened from a link
  useEffect(() => {
    if (code) analyse()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const load = () => {
    const s = parseAny(paste)
    if (!s) return setError("That doesn't look like a Position ID, an XGID or a Gammonly link.")
    setPaste('')
    change(s)
  }

  const shownPos: Position =
    preview !== null && moves?.[preview] ? ([moves[preview].board[1], moves[preview].board[0]] as Position) : setup.pos
  const off: [number, number] = [borneOff(setup.pos[0]), borneOff(setup.pos[1])]
  const best = cube ? Math.max(cube.noDouble, Math.min(cube.doubleTake, cube.doubleDrop)) : 0
  const re = setup.cube.owner !== -1

  return (
    <div className="shell">
      <AppBar crumbs={<strong>Analysis board</strong>} />
      <main className="page play analysisPage">
        <section className="boardCol">
          <div className={`boardFrame${editing ? ' editingBoard' : ''}`}>
            <Board
              pos={shownPos}
              dice={setup.dice}
              usedFlags={[]}
              diceOwner={0}
              cube={setup.cube}
              sources={new Set()}
              selected={null}
              targets={new Set()}
              onSource={() => {}}
              onTarget={() => {}}
              names={['YOU', 'OPP']}
              onPointClick={editing ? (n) => change({ ...setup, pos: editPoint(setup.pos, n, brush) }) : undefined}
            />
          </div>
          {editing && (
            <div className="reviewToolbar boardFrame editTools">
              <div className="segmented" role="radiogroup" aria-label="What a tap does">
                <button className={brush === 0 ? 'on' : ''} onClick={() => setBrush(0)}>
                  <span className="colourDot p0" /> Add yours
                </button>
                <button className={brush === 1 ? 'on' : ''} onClick={() => setBrush(1)}>
                  <span className="colourDot p1" /> Add theirs
                </button>
                <button className={brush === 'erase' ? 'on' : ''} onClick={() => setBrush('erase')}>
                  Remove
                </button>
              </div>
              <div className="btnRow tight">
                <button className="btn ghost sm" onClick={() => change({ ...setup, pos: initialPosition() })}>
                  Starting position
                </button>
                <button className="btn ghost sm" onClick={() => change({ ...setup, pos: [new Array(25).fill(0), new Array(25).fill(0)] })}>
                  Clear
                </button>
              </div>
            </div>
          )}
          <p className="muted editHelp">
            {editing
              ? 'Tap a point to add a checker, or tap the bar in the middle. Checkers not on the board count as borne off.'
              : 'You are on roll, at the bottom, moving anticlockwise to your home board on the right.'}
          </p>
        </section>

        <aside className="sidebar">
          <div className="card analysisSetup">
            <div className="cardHead">
              <h2>Position</h2>
              <button className="btn ghost sm" onClick={() => setEditing(!editing)}>
                {editing ? 'Done' : 'Edit'}
              </button>
            </div>
            <div className="setupGrid">
              <label>
                Dice
                <span className="pair">
                  <select
                    value={setup.dice ? setup.dice[0] : 0}
                    onChange={(e) => {
                      const v = Number(e.target.value)
                      change({ ...setup, dice: v ? ([v, setup.dice?.[1] ?? v] as Dice) : null })
                    }}
                  >
                    <option value={0}>To roll</option>
                    {[1, 2, 3, 4, 5, 6].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                  {setup.dice && (
                    <select value={setup.dice[1]} onChange={(e) => change({ ...setup, dice: [setup.dice![0], Number(e.target.value)] })}>
                      {[1, 2, 3, 4, 5, 6].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  )}
                </span>
              </label>
              <label>
                Cube
                <span className="pair">
                  <select value={setup.cube.value} onChange={(e) => change({ ...setup, cube: { value: Number(e.target.value), owner: Number(e.target.value) === 1 ? -1 : setup.cube.owner } })}>
                    {CUBES.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                  <select
                    value={setup.cube.owner}
                    disabled={setup.cube.value === 1}
                    onChange={(e) => change({ ...setup, cube: { ...setup.cube, owner: Number(e.target.value) as -1 | 0 | 1 } })}
                  >
                    <option value={-1}>centred</option>
                    <option value={0}>yours</option>
                    <option value={1}>theirs</option>
                  </select>
                </span>
              </label>
              <label>
                Match
                <select value={setup.length} onChange={(e) => change({ ...setup, length: Number(e.target.value), score: [0, 0], crawford: false })}>
                  {LENGTHS.map((v) => (
                    <option key={v} value={v}>
                      {v === 0 ? 'Money game' : `${v}-point match`}
                    </option>
                  ))}
                </select>
              </label>
              {setup.length > 0 && (
                <label>
                  Score (you–them)
                  <span className="pair">
                    {[0, 1].map((k) => (
                      <select
                        key={k}
                        value={setup.score[k]}
                        onChange={(e) => {
                          const sc: [number, number] = [...setup.score]
                          sc[k] = Number(e.target.value)
                          change({ ...setup, score: sc })
                        }}
                      >
                        {Array.from({ length: setup.length }, (_, v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    ))}
                  </span>
                </label>
              )}
              {setup.length > 0 && (setup.score[0] === setup.length - 1 || setup.score[1] === setup.length - 1) && (
                <label className="check">
                  <input type="checkbox" checked={setup.crawford} onChange={(e) => change({ ...setup, crawford: e.target.checked })} /> Crawford game
                </label>
              )}
            </div>
            <div className="muted setupPips">
              Pips: you {pipCount(setup.pos[0])}, them {pipCount(setup.pos[1])} · off: {off[0]} and {off[1]}
            </div>
            <div className="btnRow">
              <button className="btn primary lg" onClick={analyse} disabled={busy}>
                {busy ? 'Monty is thinking…' : setup.dice ? 'Find the best move' : `${re ? 'Redouble' : 'Double'}, take or pass?`}
              </button>
              <button className="btn secondary lg" onClick={() => change(swapSides(setup))} title="Put the other side on roll">
                Swap sides
              </button>
            </div>
            {setup.dice && legalCount === 0 && <div className="practiceNote">No legal move with this roll.</div>}
            {error && (
              <Alert tone="danger">
                <span>{error}</span>
              </Alert>
            )}
          </div>

          {moves && (
            <div className="card verdict">
              <div className="cardHead">
                <h2>
                  Best moves for {setup.dice![0]}-{setup.dice![1]}
                </h2>
                <span className="muted">tap one to see it</span>
              </div>
              <table className="alts pickable">
                <thead>
                  <tr>
                    <th>Move</th>
                    <th className="num">Win</th>
                    <th className="num">Gammon</th>
                    <th className="num">Equity</th>
                  </tr>
                </thead>
                <tbody>
                  {moves.slice(0, 10).map((m, i) => (
                    <tr key={m.move} className={preview === i ? 'played' : ''} onClick={() => setPreview(preview === i ? null : i)}>
                      <td>{m.move}</td>
                      <td className="num winCol">{m.probs ? `${Math.round(m.probs[0] * 100)}%` : "–"}</td>
                      <td className="num winCol">{m.probs ? `${Math.round(m.probs[1] * 100)}%` : "–"}</td>
                      <td className={`num${i === 0 ? ' zero' : ''}`}>{i === 0 ? m.equity.toFixed(3) : `−${(-m.eqdiff).toFixed(3)}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {cube && (
            <div className="card verdict">
              <div className="cardHead">
                <h2>Cube decision</h2>
              </div>
              <div className="verdictLoss">
                Monty says: <strong>{cube.text}</strong>
              </div>
              <table className="alts">
                <tbody>
                  {(
                    [
                      [re ? 'No redouble' : 'No double', cube.noDouble],
                      [`${re ? 'Redouble' : 'Double'}, take`, cube.doubleTake],
                      [`${re ? 'Redouble' : 'Double'}, pass`, cube.doubleDrop],
                    ] as [string, number][]
                  ).map(([name, v]) => (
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
              <div className="muted">
                You win {Math.round(cube.probs[0] * 100)}% (gammons {Math.round(cube.probs[1] * 100)}%), they win a gammon {Math.round(cube.probs[3] * 100)}%.
              </div>
            </div>
          )}

          <div className="card shareCard">
            <div className="cardHead">
              <h2>Share or load</h2>
            </div>
            <button
              className="btn secondary block"
              onClick={() => {
                navigator.clipboard?.writeText(link).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                })
              }}
            >
              {copied ? 'Link copied' : 'Copy link to this position'}
            </button>
            <dl className="codes">
              <dt>Position ID</dt>
              <dd className="mono">{positionId(setup.pos)}</dd>
              <dt>XGID</dt>
              <dd className="mono">{toXgid(setup)}</dd>
            </dl>
            <form
              className="joinRow"
              onSubmit={(e) => {
                e.preventDefault()
                load()
              }}
            >
              <input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste a Position ID, XGID or link" aria-label="Position code" />
              <button className="btn secondary" type="submit" disabled={!paste.trim()}>
                Load
              </button>
            </form>
          </div>
          <a className="btn ghost sm" href={href({ page: 'play' })}>
            <Icon name="back" /> Back to Play
          </a>
        </aside>
      </main>
    </div>
  )
}
