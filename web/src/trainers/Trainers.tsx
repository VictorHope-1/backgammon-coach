// Trainers (#/train): short scored drills. Opening rolls and replies, pip counting,
// and race cube decisions. Ten questions a run; best scores stay on this device.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Board } from '../components/Board'
import { Alert, AppBar, Icon } from '../components/ui'
import { pipCount, positionKey, stepsToText, type Position } from '../game/rules'
import { href, type Route } from '../nav'
import type { CubeAnswer, CubePuzzle } from '../puzzles/library'
import { CubeTable } from '../puzzles/PuzzleSolve'
import { useMoveInput } from '../useMoveInput'
import { bestScores, grade, loadOpenings, loadPipPositions, loadRace, pick, saveScore, type OpeningItem, type TrainerId } from './data'
import './trainers.css'

const RUN = 10

export default function Trainers({ route }: { route: Route }) {
  const kind = route.page === 'trainer' ? route.kind : undefined
  if (kind === 'openings') return <OpeningDrill />
  if (kind === 'pips') return <PipDrill />
  if (kind === 'race') return <RaceDrill />
  return <Hub />
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="shell">
      <AppBar
        crumbs={<strong>{title}</strong>}
        actions={
          <a className="btn ghost sm" href={href({ page: 'trainer' })}>
            <Icon name="back" /> Trainers
          </a>
        }
      />
      {children}
    </div>
  )
}

function Hub() {
  const best = bestScores()
  const card = (to: 'openings' | 'pips' | 'race', title: string, blurb: string, scores: [string, TrainerId][]) => (
    <a className="card trainerCard" href={href({ page: 'trainer', kind: to })}>
      <span className="trainerTitle">{title}</span>
      <span className="trainerBlurb">{blurb}</span>
      <span className="trainerBest">
        {scores.map(([name, id]) => (
          <span key={id}>
            {name}: {best[id] !== undefined ? `best ${best[id]}/${RUN}` : 'not tried yet'}
          </span>
        ))}
      </span>
    </a>
  )
  return (
    <div className="shell">
      <AppBar crumbs={<strong>Trainers</strong>} />
      <main className="page trainersPage">
        <section className="card hero">
          <div className="eyebrow">Trainers</div>
          <h1>Quick drills</h1>
          <p>Ten questions a go. They're short enough to do while the kettle boils, and the answers come from Monty's deepest look at each position.</p>
        </section>
        <div className="trainerGrid">
          {card('openings', 'Openings', 'The best play for every opening roll, and how to reply to each opening.', [
            ['Opening rolls', 'openings'],
            ['Replies', 'replies'],
          ])}
          {card('pips', 'Pip counting', 'Count the pips in real positions, against the clock.', [['Pip counts', 'pips']])}
          {card('race', 'Race cube', 'Double, take or pass in a pure race. Learn where the lines are.', [['Race decisions', 'race']])}
        </div>
      </main>
    </div>
  )
}

function Summary({ id, right, onAgain, extra }: { id: TrainerId; right: number; onAgain: () => void; extra?: string }) {
  const [record] = useState(() => saveScore(id, right))
  return (
    <div className="card verdict trainerSummary">
      <div className="resultTitle">
        {right} out of {RUN}
      </div>
      <div className="resultSub">
        {right === RUN ? 'Every one right.' : right >= 7 ? 'Good going.' : 'Keep at it. These stick with practice.'}
        {record && right > 0 ? ' That beats your best.' : ''}
        {extra ? ` ${extra}` : ''}
      </div>
      <div className="btnRow">
        <button className="btn primary lg" onClick={onAgain}>
          Go again
        </button>
        <a className="btn secondary lg" href={href({ page: 'trainer' })}>
          Other trainers
        </a>
      </div>
    </div>
  )
}

function Progress({ i, right }: { i: number; right: number }) {
  return (
    <div className="trainerProgress">
      <span>
        Question {Math.min(i + 1, RUN)} of {RUN}
      </span>
      <span>{right} right</span>
    </div>
  )
}

function useData<T>(load: () => Promise<T>): [T | null, string | null] {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    load()
      .then(setData)
      .catch((e) => setError((e as Error).message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return [data, error]
}

// ---------- openings ----------

function OpeningDrill() {
  const [all, error] = useData(loadOpenings)
  const [mode, setMode] = useState<'openings' | 'replies'>('openings')
  const [run, setRun] = useState(0)
  const items = useMemo(() => (all ? pick(all.filter((p) => (mode === 'replies') === !!p.after), RUN) : []), [all, mode, run])
  const [i, setI] = useState(0)
  const [right, setRight] = useState(0)
  const restart = (m = mode) => {
    setMode(m)
    setRun((r) => r + 1)
    setI(0)
    setRight(0)
  }
  return (
    <Shell title="Openings">
      <main className="page play puzzlePage">
        {error && <Alert tone="danger">{error}</Alert>}
        {!all && !error && <div className="skel skelBoard" />}
        {all && i < RUN && items[i] && (
          <OpeningQuestion
            key={`${run}-${i}`}
            item={items[i]}
            header={
              <>
                <div className="segmented" role="radiogroup" aria-label="Which drill">
                  <button className={mode === 'openings' ? 'on' : ''} aria-checked={mode === 'openings'} role="radio" onClick={() => restart('openings')}>
                    Opening rolls
                  </button>
                  <button className={mode === 'replies' ? 'on' : ''} aria-checked={mode === 'replies'} role="radio" onClick={() => restart('replies')}>
                    Replies
                  </button>
                </div>
                <Progress i={i} right={right} />
              </>
            }
            onDone={(ok) => {
              if (ok) setRight((r) => r + 1)
              setI((n) => n + 1)
            }}
          />
        )}
        {all && i >= RUN && <Summary id={mode} right={right} onAgain={() => restart()} />}
      </main>
    </Shell>
  )
}

function OpeningQuestion({ item, header, onDone }: { item: OpeningItem; header: React.ReactNode; onDone: (ok: boolean) => void }) {
  const [answer, setAnswer] = useState<{ text: string; loss: number | null; position: Position } | null>(null)
  const input = useMoveInput(item.position, item.dice, !answer)
  const check = () => {
    const play = input.play
    if (!play) return
    const key = positionKey(play.position)
    const found = item.moves.find((m) => positionKey(m.position) === key)
    setAnswer({ text: found?.text ?? stepsToText(play.steps), loss: found ? found.loss : null, position: play.position })
  }
  const g = answer ? grade(answer.loss) : null
  const prompt = item.after
    ? `Your opponent opened ${item.openingRoll![0]}-${item.openingRoll![1]} and played ${item.after}. You rolled ${item.dice[0]}-${item.dice[1]}.`
    : `Opening roll: ${item.dice[0]}-${item.dice[1]}. How do you play it?`
  return (
    <>
      <section className="boardCol">
        <div className="boardFrame">
          <Board
            pos={answer ? answer.position : (input.shownPos ?? item.position)}
            dice={answer ? null : item.dice}
            usedFlags={answer ? [] : input.usedFlags}
            diceOwner={0}
            cube={item.cube}
            sources={answer ? new Set() : input.sources}
            selected={answer ? null : input.selected}
            targets={answer ? new Set() : input.targets}
            onSource={input.onSource}
            onTarget={input.onTarget}
            onQuick={input.onQuick}
            names={['YOU', 'OPP']}
          />
        </div>
      </section>
      <aside className="sidebar">
        <div className="card puzzleHead">
          {header}
          <div className="puzzlePrompt">{prompt}</div>
        </div>
        {!answer ? (
          <div className="card control">
            {input.partial.length > 0 && <div className="moveText">{stepsToText(input.partial)}</div>}
            <div className="btnRow">
              <button className="btn primary lg" disabled={!input.complete} onClick={check}>
                <Icon name="check" /> Check
              </button>
              <button className="btn secondary lg" disabled={input.partial.length === 0} onClick={input.reset}>
                Undo
              </button>
            </div>
          </div>
        ) : (
          <div className={`card verdict answerCard ${g === 'wrong' ? 'bad' : 'ok'}`}>
            <div className="resultBanner">
              <span className="resultIcon">
                <Icon name={g === 'wrong' ? 'x' : 'check'} size={22} />
              </span>
              <div>
                <div className="resultTitle">{g === 'best' ? 'Spot on' : g === 'fine' ? 'Close enough' : 'Not this time'}</div>
                <div className="resultSub">
                  {g === 'best'
                    ? `${answer.text} is Monty's play.`
                    : g === 'fine'
                      ? `${answer.text} is only ${answer.loss!.toFixed(3)} behind ${item.moves[0].text}. Strong players use both.`
                      : `You played ${answer.text}. Monty plays ${item.moves[0].text}.`}
                </div>
              </div>
            </div>
            <table className="alts">
              <thead>
                <tr>
                  <th>Monty's top plays</th>
                  <th className="num">Loss</th>
                </tr>
              </thead>
              <tbody>
                {item.moves.slice(0, 4).map((m) => (
                  <tr key={m.text} className={m.text === answer.text ? 'played' : ''}>
                    <td>
                      {m.text}
                      {m.text === answer.text && <span className="playedTag">you</span>}
                    </td>
                    <td className={`num${m.loss < 0.0005 ? ' zero' : ''}`}>{m.loss < 0.0005 ? 'best' : `−${m.loss.toFixed(3)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button className="btn primary lg block" onClick={() => onDone(g !== 'wrong')}>
              Next <Icon name="next" />
            </button>
          </div>
        )}
      </aside>
    </>
  )
}

// ---------- pip counting ----------

type PipAsk = 'you' | 'opp' | 'diff'

function PipDrill() {
  const [all, error] = useData(loadPipPositions)
  const [run, setRun] = useState(0)
  const qs = useMemo(
    () => (all ? pick(all, RUN).map((position, n) => ({ position, ask: (['you', 'opp', 'diff'] as PipAsk[])[n % 3] })) : []),
    [all, run],
  )
  const [i, setI] = useState(0)
  const [right, setRight] = useState(0)
  const [times, setTimes] = useState<number[]>([])
  const avg = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0
  return (
    <Shell title="Pip counting">
      <main className="page play puzzlePage">
        {error && <Alert tone="danger">{error}</Alert>}
        {!all && !error && <div className="skel skelBoard" />}
        {all && i < RUN && qs[i] && (
          <PipQuestion
            key={`${run}-${i}`}
            position={qs[i].position}
            ask={qs[i].ask}
            header={<Progress i={i} right={right} />}
            onDone={(ok, secs) => {
              if (ok) setRight((r) => r + 1)
              setTimes((t) => [...t, secs])
              setI((n) => n + 1)
            }}
          />
        )}
        {all && i >= RUN && (
          <Summary
            id="pips"
            right={right}
            extra={`You took ${avg} seconds a count on average.`}
            onAgain={() => {
              setRun((r) => r + 1)
              setI(0)
              setRight(0)
              setTimes([])
            }}
          />
        )}
      </main>
    </Shell>
  )
}

function PipQuestion({ position, ask, header, onDone }: { position: Position; ask: PipAsk; header: React.ReactNode; onDone: (ok: boolean, secs: number) => void }) {
  const you = pipCount(position[0])
  const opp = pipCount(position[1])
  const truth = ask === 'you' ? you : ask === 'opp' ? opp : you - opp
  const [value, setValue] = useState('')
  const [answer, setAnswer] = useState<number | null>(null)
  const [secs, setSecs] = useState(0)
  const started = useRef(Date.now())
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (answer !== null) return
    const t = setInterval(() => setSecs(Math.floor((Date.now() - started.current) / 1000)), 250)
    return () => clearInterval(t)
  }, [answer])
  useEffect(() => field.current?.focus(), [])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const n = Number(value.trim().replace(/^\+/, ''))
    if (!Number.isFinite(n) || value.trim() === '') return
    setSecs(Math.round((Date.now() - started.current) / 1000))
    setAnswer(n)
  }
  const ok = answer === truth
  const question =
    ask === 'you'
      ? "What's your pip count?"
      : ask === 'opp'
        ? "What's your opponent's pip count?"
        : 'How far ahead are you? Type a minus number if you are behind.'
  return (
    <>
      <section className="boardCol">
        <div className="boardFrame">
          <Board pos={position} dice={null} usedFlags={[]} diceOwner={0} cube={{ value: 1, owner: -1 }} sources={new Set()} selected={null} targets={new Set()} onSource={() => {}} onTarget={() => {}} names={["YOU", "OPP"]} />
        </div>
      </section>
      <aside className="sidebar">
        <div className="card puzzleHead">
          {header}
          <div className="puzzlePrompt">{question}</div>
          <div className="trainerClock">{secs}s</div>
        </div>
        {answer === null ? (
          <form className="card control" onSubmit={submit}>
            <input
              ref={field}
              className="pipInput"
              inputMode={ask === 'diff' ? 'text' : 'numeric'}
              pattern={ask === 'diff' ? '[-+]?[0-9]*' : '[0-9]*'}
              aria-label="Your answer"
              value={value}
              onChange={(e) => setValue(e.target.value.replace(/[^0-9+-]/g, ''))}
            />
            <button className="btn primary lg" disabled={value.trim() === ''}>
              <Icon name="check" /> Check
            </button>
          </form>
        ) : (
          <div className={`card verdict answerCard ${ok ? 'ok' : 'bad'}`}>
            <div className="resultBanner">
              <span className="resultIcon">
                <Icon name={ok ? 'check' : 'x'} size={22} />
              </span>
              <div>
                <div className="resultTitle">{ok ? `Right, in ${secs} seconds` : Math.abs(answer - truth) <= 3 ? 'Nearly' : 'Not quite'}</div>
                <div className="resultSub">
                  You have {you} pips and your opponent has {opp}, so you're {you === opp ? 'level' : you < opp ? `${opp - you} ahead` : `${you - opp} behind`}.
                  {!ok && ` You said ${answer}.`}
                </div>
              </div>
            </div>
            <p className="muted trainerTip">
              Tip: count in groups. Five checkers on your 6-point is 30, and it's quicker to count the difference between the two sides point by point than
              both totals.
            </p>
            <button className="btn primary lg block" onClick={() => onDone(ok, secs)}>
              Next <Icon name="next" />
            </button>
          </div>
        )}
      </aside>
    </>
  )
}

// ---------- race cube ----------

function RaceDrill() {
  const [all, error] = useData(loadRace)
  const [run, setRun] = useState(0)
  const items = useMemo(() => (all ? pick(all, RUN) : []), [all, run])
  const [i, setI] = useState(0)
  const [right, setRight] = useState(0)
  return (
    <Shell title="Race cube">
      <main className="page play puzzlePage">
        {error && <Alert tone="danger">{error}</Alert>}
        {!all && !error && <div className="skel skelBoard" />}
        {all && i < RUN && items[i] && (
          <RaceQuestion
            key={`${run}-${i}`}
            p={items[i]}
            header={<Progress i={i} right={right} />}
            onDone={(ok) => {
              if (ok) setRight((r) => r + 1)
              setI((n) => n + 1)
            }}
          />
        )}
        {all && i >= RUN && (
          <Summary
            id="race"
            right={right}
            onAgain={() => {
              setRun((r) => r + 1)
              setI(0)
              setRight(0)
            }}
          />
        )}
      </main>
    </Shell>
  )
}

function RaceQuestion({ p, header, onDone }: { p: CubePuzzle; header: React.ReactNode; onDone: (ok: boolean) => void }) {
  const [answer, setAnswer] = useState<CubeAnswer | null>(null)
  const take = p.kind === 'take'
  // the doubler is the side on roll; in a take question that's the opponent
  const doubler = take ? pipCount(p.position[1]) : pipCount(p.position[0])
  const other = take ? pipCount(p.position[0]) : pipCount(p.position[1])
  const lead = other - doubler
  const pct = Math.round((1000 * lead) / doubler) / 10
  const ok = answer === p.answer
  const name = (a: CubeAnswer) => (a === 'double' ? 'Double' : a === 'nodouble' ? 'No double' : a === 'take' ? 'Take' : 'Pass')
  return (
    <>
      <section className="boardCol">
        <div className="boardFrame">
          <Board
            pos={p.position}
            dice={null}
            usedFlags={[]}
            diceOwner={0}
            cube={take && !answer ? { value: 2, owner: -1 } : p.cube}
            sources={new Set()}
            selected={null}
            targets={new Set()}
            onSource={() => {}}
            onTarget={() => {}}
            names={['YOU', 'OPP']}
          />
        </div>
      </section>
      <aside className="sidebar">
        <div className="card puzzleHead">
          {header}
          <div className="puzzlePrompt">{take ? 'Your opponent doubles. Take or pass?' : "You're on roll in a race. Double?"}</div>
          <div className="puzzleMeta">
            <span>
              You {pipCount(p.position[0])} pips · Opponent {pipCount(p.position[1])} pips
            </span>
            <span>Money game, cube centred</span>
          </div>
        </div>
        {!answer ? (
          <div className="card control">
            <div className="btnRow">
              {(take ? (['take', 'pass'] as CubeAnswer[]) : (['double', 'nodouble'] as CubeAnswer[])).map((a, n) => (
                <button key={a} className={`btn ${n === 0 ? 'primary' : 'secondary'} lg`} onClick={() => setAnswer(a)}>
                  {name(a)}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className={`card verdict answerCard ${ok ? 'ok' : 'bad'}`}>
            <div className="resultBanner">
              <span className="resultIcon">
                <Icon name={ok ? 'check' : 'x'} size={22} />
              </span>
              <div>
                <div className="resultTitle">{ok ? 'Right' : 'Not quite'}</div>
                <div className="resultSub">
                  {ok ? `${name(p.answer)} is right here.` : `You said ${name(answer).toLowerCase()}. The right answer is ${name(p.answer).toLowerCase()}.`}
                </div>
              </div>
            </div>
            <CubeTable p={p} noDoubleRow={!take} />
            <p className="muted trainerTip">
              {take ? 'Your opponent' : 'You'} {lead > 0 ? `${take ? 'leads' : 'lead'} by ${lead} ${lead === 1 ? 'pip' : 'pips'} (${pct}%)` : lead < 0 ? `${take ? 'trails' : 'trail'} by ${-lead} ${lead === -1 ? 'pip' : 'pips'}` : `${take ? 'is' : 'are'} level`}{' '}
              and {take ? "they're" : "you're"} on roll, which is worth about 4 pips. A handy rule for races of 60 pips or more: double
              with a lead of about 8%, redouble from 9%, and the other side should pass from about 12%. Shorter races need a smaller lead.
            </p>
            <button className="btn primary lg block" onClick={() => onDone(ok)}>
              Next <Icon name="next" />
            </button>
          </div>
        )}
      </aside>
    </>
  )
}
