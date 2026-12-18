// Learn tab: the lesson tree, the lesson player, and the first-open welcome.
import { useState } from 'react'
import { Board } from '../components/Board'
import { AppBar, Icon } from '../components/ui'
import { positionKey, stepsToText, type Position } from '../game/rules'
import { href, navigate, type Route } from '../nav'
import { useMoveInput } from '../useMoveInput'
import { LESSONS, type Lesson, type Step } from './lessons'
import { completeLesson, decide, resetLearn, useLearn } from './progress'

import { PRACTICE_FLAG } from './progress'

export function startPractice() {
  sessionStorage.setItem(PRACTICE_FLAG, '1')
  navigate({ page: 'play' })
}

export default function Learn({ route }: { route: Route }) {
  if (route.page === 'lesson') {
    const lesson = LESSONS.find((l) => l.id === route.id)
    if (lesson && !lesson.practice) return <LessonPlayer key={lesson.id} lesson={lesson} />
  }
  return <LearnTree />
}

function LearnTree() {
  const progress = useLearn()
  const done = LESSONS.filter((l) => progress.done[l.id]).length
  const next = LESSONS.find((l) => !progress.done[l.id])
  return (
    <div className="shell">
      <AppBar />
      <main className="page learnPage">
        <section className="card hero learnHero">
          <div className="eyebrow">Learn backgammon</div>
          <h1>From the rules to your first game</h1>
          <p>
            {LESSONS.length - 1} short lessons where you try the moves yourself, then a practice game against Monty. It takes
            about 15 minutes. If you already know the rules, skip to whichever lesson you like.
          </p>
          <div className="learnBar" aria-label={`${done} of ${LESSONS.length} done`}>
            <span style={{ width: `${(100 * done) / LESSONS.length}%` }} />
          </div>
          <div className="heroActions">
            {next ? (
              <a className="btn primary lg" href={next.practice ? undefined : href({ page: 'lesson', id: next.id })} onClick={next.practice ? startPractice : undefined}>
                <Icon name="play" /> {done === 0 ? 'Start learning' : `Continue: ${next.title}`}
              </a>
            ) : (
              <span className="badge won dot">Course complete</span>
            )}
            <span className="muted">
              {done} of {LESSONS.length} done
            </span>
            {done > 0 && (
              <button className="btn ghost sm" onClick={resetLearn}>
                Start over
              </button>
            )}
          </div>
        </section>

        <a className="card trainerLink" href={href({ page: 'trainer' })}>
          <span>
            <strong>Trainers</strong>
            <small className="muted">Quick drills on opening moves, pip counting and race doubles.</small>
          </span>
          <Icon name="next" />
        </a>

        <ol className="tree">
          {LESSONS.map((l, i) => {
            const isDone = !!progress.done[l.id]
            const isNext = next?.id === l.id
            const body = (
              <>
                <span className={`treeNode${isDone ? ' done' : isNext ? ' next' : ''}`}>
                  {isDone ? <Icon name="check" size={20} /> : l.practice ? <Icon name="play" size={18} /> : i + 1}
                </span>
                <span className="treeText">
                  <span className="treeTitle">{l.title}</span>
                  <span className="treeBlurb">{l.blurb}</span>
                  <span className="treeMeta">{l.practice ? 'Game vs Monty' : `${l.steps.length} steps`}</span>
                </span>
                <Icon name="next" />
              </>
            )
            return (
              <li key={l.id} className={isNext ? 'current' : ''}>
                {l.practice ? (
                  <button className="treeItem" onClick={startPractice}>
                    {body}
                  </button>
                ) : (
                  <a className="treeItem" href={href({ page: 'lesson', id: l.id })}>
                    {body}
                  </a>
                )}
              </li>
            )
          })}
        </ol>
      </main>
    </div>
  )
}

function LessonPlayer({ lesson }: { lesson: Lesson }) {
  const [i, setI] = useState(0)
  const [solved, setSolved] = useState<Record<number, boolean>>({})
  const step = lesson.steps[i]
  const last = i === lesson.steps.length - 1
  const idx = LESSONS.indexOf(lesson)
  const nextLesson = LESSONS[idx + 1]
  const canGoOn = step.kind === 'info' || solved[i]

  const finish = () => {
    completeLesson(lesson.id)
    if (!nextLesson) navigate({ page: 'learn' })
    else if (nextLesson.practice) navigate({ page: 'learn' })
    else navigate({ page: 'lesson', id: nextLesson.id })
  }

  return (
    <div className="shell">
      <AppBar
        crumbs={
          <>
            <strong>{lesson.title}</strong>
            <span>
              Step {i + 1} of {lesson.steps.length}
            </span>
          </>
        }
        actions={
          <a className="btn ghost sm" href={href({ page: 'learn' })}>
            <Icon name="back" /> Lessons
          </a>
        }
      />
      <StepView key={`${lesson.id}-${i}`} step={step} solved={!!solved[i]} onSolved={() => setSolved({ ...solved, [i]: true })}>
        <div className="stepDots" aria-hidden="true">
          {lesson.steps.map((_, n) => (
            <span key={n} className={n === i ? 'on' : n < i ? 'past' : ''} />
          ))}
        </div>
        <div className="btnRow">
          <button className="btn secondary lg" onClick={() => setI(i - 1)} disabled={i === 0}>
            <Icon name="prev" /> Back
          </button>
          {last ? (
            <button className="btn primary lg" onClick={finish} disabled={!canGoOn}>
              {nextLesson ? (nextLesson.practice ? 'Finish' : 'Next lesson') : 'Finish'} <Icon name="next" />
            </button>
          ) : (
            <button className="btn primary lg" onClick={() => setI(i + 1)} disabled={!canGoOn}>
              Next <Icon name="next" />
            </button>
          )}
        </div>
        {!canGoOn && <div className="statusHint centerHint">{step.kind === 'quiz' ? 'Pick an answer to carry on.' : 'Make the move to carry on.'}</div>}
      </StepView>
    </div>
  )
}

function StepView({ step, solved, onSolved, children }: { step: Step; solved: boolean; onSolved: () => void; children: React.ReactNode }) {
  const isMove = step.kind === 'move'
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [hint, setHint] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const [after, setAfter] = useState<Position | null>(null)
  const startPos = step.pos ?? null
  const input = useMoveInput(isMove ? step.pos : null, isMove ? step.dice : null, isMove && !solved && !after)

  const check = () => {
    if (step.kind !== 'move' || !input.play) return
    const ok = step.goal(input.play.position)
    setAfter(input.play.position)
    setResult({ ok, text: ok ? step.success : `${stepsToText(input.play.steps)} isn't it. ${step.hint}` })
    if (ok) onSolved()
  }
  const retry = () => {
    setAfter(null)
    setResult(null)
    input.reset()
  }

  const shown = isMove ? (after ?? input.shownPos ?? step.pos) : startPos
  const dice = step.kind === 'move' ? step.dice : step.kind === 'info' ? (step.dice ?? null) : null

  return (
    <main className="page play lessonPage">
      <section className="boardCol">
        <div className="boardFrame">
          {shown ? (
            <Board
              key={positionKey(startPos ?? shown)}
              pos={shown}
              dice={dice}
              usedFlags={isMove ? input.usedFlags : []}
              diceOwner={0}
              cube={{ value: 1, owner: -1 }}
              sources={isMove && !after ? input.sources : new Set()}
              selected={isMove && !after ? input.selected : null}
              targets={isMove && !after ? input.targets : new Set()}
              onSource={input.onSource}
              onTarget={input.onTarget}
              highlight={step.kind === 'info' ? step.highlight : undefined}
              names={['YOU', 'OPP']}
            />
          ) : (
            <div className="card noBoard">
              <Icon name="book" size={40} />
            </div>
          )}
        </div>
      </section>
      <aside className="sidebar">
        <div className="card lessonCard">
          <div className="eyebrow">{step.kind === 'move' ? 'Your turn' : step.kind === 'quiz' ? 'Quiz' : 'Lesson'}</div>
          <h2 className="lessonTitle">{step.title}</h2>
          {step.text.map((t) => (
            <p key={t}>{t}</p>
          ))}

          {step.kind === 'move' && (
            <>
              {input.partial.length > 0 && !after && <div className="moveText">{stepsToText(input.partial)}</div>}
              {!after && !solved && (
                <div className="btnRow">
                  <button className="btn primary" disabled={!input.complete} onClick={check}>
                    <Icon name="check" /> Check
                  </button>
                  <button className="btn secondary" disabled={input.partial.length === 0} onClick={input.reset}>
                    Undo
                  </button>
                  {!hint && (
                    <button className="btn ghost" onClick={() => setHint(true)}>
                      <Icon name="bulb" /> Hint
                    </button>
                  )}
                </div>
              )}
              {hint && !result && <div className="hintText">{step.hint}</div>}
              {result && (
                <div className={`lessonResult ${result.ok ? 'ok' : 'bad'}`}>
                  <Icon name={result.ok ? 'check' : 'x'} size={18} />
                  <span>{result.text}</span>
                  {!result.ok && (
                    <button className="btn secondary sm" onClick={retry}>
                      Try again
                    </button>
                  )}
                </div>
              )}
              {solved && !result && <div className="lessonResult ok">{step.success}</div>}
            </>
          )}

          {step.kind === 'quiz' && (
            <div className="quizOptions">
              {step.options.map((o, n) => {
                const state = picked === null ? '' : n === step.answer ? 'right' : n === picked ? 'wrong' : ''
                return (
                  <button
                    key={o}
                    className={`quizOption ${state}`}
                    disabled={picked !== null && picked === step.answer}
                    onClick={() => {
                      setPicked(n)
                      if (n === step.answer) onSolved()
                    }}
                  >
                    {o}
                  </button>
                )
              })}
              {picked !== null && (
                <div className={`lessonResult ${picked === step.answer ? 'ok' : 'bad'}`}>
                  <Icon name={picked === step.answer ? 'check' : 'x'} size={18} />
                  <span>{picked === step.answer ? step.explain : 'Not quite. Have another go.'}</span>
                </div>
              )}
            </div>
          )}
        </div>
        <div className="card lessonNav">{children}</div>
      </aside>
    </main>
  )
}

/** First open on a new account: learn the basics, or skip (the Learn tab stays). */
export function Welcome() {
  return (
    <div className="modalBackdrop">
      <div className="modal welcome" role="dialog" aria-modal="true" aria-labelledby="welcomeTitle">
        <div className="welcomeIcon">
          <Icon name="book" size={28} />
        </div>
        <h2 id="welcomeTitle">Welcome to Gammonly</h2>
        <p>If you're new to backgammon, there's a short course that covers the rules and a few good opening moves. It ends with a practice game against Monty where you can ask for hints.</p>
        <div className="welcomeActions">
          <button
            className="btn primary lg block"
            onClick={() => {
              decide()
              navigate({ page: 'lesson', id: LESSONS[0].id })
            }}
          >
            Learn the basics (about 15 minutes)
          </button>
          <button className="btn ghost lg block" onClick={decide}>
            Skip, I know how to play
          </button>
        </div>
        <p className="muted welcomeNote">The course stays in the Learn tab if you want it later.</p>

      </div>
    </div>
  )
}
