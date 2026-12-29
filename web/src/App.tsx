import { useContext, useEffect, useState, type CSSProperties } from 'react'
import './App.css'
import { BOT, botStep, botToAct } from './bot'
import { LEVELS, levelInfo, type BotLevel } from './levels'
import { PERSONAS, personaInfo } from './personas'
import { Board } from './components/Board'
import { InstallHint } from './components/InstallHint'
import { AccuracyBadge, Review } from './components/Review'
import { AccountContext, Alert, AppBar, Icon, useConfirm } from './components/ui'
import { FriendsCard } from './friends/FriendsCard'
import { accuracy, combineSummaries, performanceRating, ratingName } from './game/review'
import { deleteMatch, historyByMatch, loadHistory, matchIdOf, recordMatch, type HistoryMatch } from './history'
import { engineHealthy, evaluateCube, rankMoves } from './engine'
import { completeLesson, PRACTICE_FLAG } from './learn/progress'
import {
  abandonMatch,
  canDouble,
  whyNoDouble,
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
import { pipCount, positionKey, stepsToText, type Play } from './game/rules'
import { useMoveInput } from './useMoveInput'
import { useAutoPlay, useCountdown, useKeepAwake, useTurnBuzz } from './useGameFeel'
import { speedFactor, useSettings } from './settings/store'
import { GameTopBar, useGameMode } from './components/GameTopBar'
import type { ShownMove } from './components/Board'
import { LandscapeGame, useLandscapePhone } from './components/LandscapeGame'
import { useProgress } from './puzzles/progress'
import { DailyGoal } from './puzzles/DailyGoal'

const BASE_SAVE_KEY = 'bg-coach-match'
const HUMAN = 0 as const
const NO_MOVE_PAUSE_MS = 1500
/** Tutor mode speaks up from a mistake (0.08) upwards. */
const TUTOR_LOSS = 0.08
const ENGINE_DOWN = import.meta.env.DEV
  ? "Monty isn't answering, so you can't play or review games. Start the engine and reload the page."
  : "Monty isn't answering right now, so you can't play or review games. Give it a minute and try again."

function load(saveKey: string): MatchState | null {
  try {
    const s = localStorage.getItem(saveKey)
    return s ? (JSON.parse(s) as MatchState) : null
  } catch {
    return null
  }
}

interface AppProps {
  /** Signed-in player on the hosted app; null when running locally. */
  user: string | null
}

export default function App({ user }: AppProps) {
  const SAVE_KEY = user ? `${BASE_SAVE_KEY}:${user}` : BASE_SAVE_KEY
  const [match, setMatch] = useState<MatchState | null>(() => load(SAVE_KEY))
  const [thinking, setThinking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [engineOk, setEngineOk] = useState<boolean | null>(null)
  const [reviewing, setReviewing] = useState<string | null>(null) // history id
  const [historyVersion, setHistoryVersion] = useState(0)
  const [dialog, ask] = useConfirm()
  const landscape = useLandscapePhone()
  const settings = useSettings()
  const pace = speedFactor(settings.speed)

  useEffect(() => {
    engineHealthy().then(setEngineOk)
  }, [])

  // Started from the Learn tab: a 1-point practice game with hints.
  useEffect(() => {
    if (sessionStorage.getItem(PRACTICE_FLAG) !== '1') return
    sessionStorage.removeItem(PRACTICE_FLAG)
    const start = async () => {
      const cur = load(SAVE_KEY)
      if (cur && cur.game.phase !== 'matchOver') {
        const ok = await ask({
          title: 'Start the practice game?',
          body: "You're in the middle of a match. Starting the practice game ends it, but the games you've played stay in your history.",
          confirmText: 'End match and practise',
          danger: true,
        })
        if (!ok) return
        recordMatch(abandonMatch(cur))
      }
      setReviewing(null)
      setMatch({ ...newMatch(1), practice: true })
    }
    start()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [hint, setHint] = useState<string | null>(null)
  useEffect(() => setHint(null), [match?.game.dice, match?.game.turn, match?.game.phase])
  useEffect(() => {
    if (match?.practice && match.game.phase === 'matchOver') completeLesson('practice')
  }, [match?.practice, match?.game.phase])

  useEffect(() => {
    if (match) {
      localStorage.setItem(SAVE_KEY, JSON.stringify(match))
      recordMatch(match)
    }
    else localStorage.removeItem(SAVE_KEY)
  }, [match, SAVE_KEY])

  // Let the bot act whenever it's its turn.
  useEffect(() => {
    if (!match || !botToAct(match) || error) return
    let cancelled = false
    setThinking(true)
    const delay = new Promise((r) => setTimeout(r, 700 * pace))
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match, error])

  const g = match?.game
  const humanMoving = !!g && g.phase === 'moving' && g.turn === HUMAN && !!g.dice

  const input = useMoveInput(g?.pos ?? null, g?.dice ?? null, humanMoving)
  const { partial, selected, shownPos, complete, noMoves, usedFlags, onSource, onTarget } = input

  // With no legal moves, show the dice briefly, then end the turn automatically.
  useEffect(() => {
    if (!noMoves || !match) return
    const t = setTimeout(() => {
      setMatch((cur) => (cur === match ? playMove(cur, currentPlays(cur)[0]) : cur))
    }, NO_MOVE_PAUSE_MS * pace)
    return () => clearTimeout(t)
  }, [noMoves, match, pace])

  const resetMove = input.reset

  // Hints: in practice games and casual games against Monty. Each one is counted on
  // the game, so your history shows which games you had help with.
  const hintable =
    !!g &&
    !thinking &&
    ((humanMoving && !noMoves) ||
      (g.phase === 'preRoll' && g.turn === HUMAN && !!match && canDouble(match)) ||
      (g.phase === 'doubled' && g.turn === BOT))
  const askHint = async () => {
    if (!match || !g) return
    setHint('…')
    try {
      let text: string
      if (g.phase === 'moving' && g.dice) {
        const best = await rankMoves(match, HUMAN, g.dice, 2)
        text = `Monty plays ${best[0]?.move ?? 'no move'}`
      } else if (g.phase === 'preRoll') {
        const c = await evaluateCube(match, HUMAN, 2)
        text = Math.min(c.doubleTake, c.doubleDrop) > c.noDouble ? 'Monty would double here.' : "Monty wouldn't double yet. Just roll."
      } else {
        const c = await evaluateCube(match, BOT, 2)
        text = c.doubleTake <= c.doubleDrop ? 'Monty would take.' : 'Monty would pass.'
      }
      setHint(text)
      if (!match.practice) setMatch((cur) => (cur && cur.game === g ? { ...cur, game: { ...cur.game, hints: (cur.game.hints ?? 0) + 1 } } : cur))
    } catch {
      setHint(null)
      setError("Couldn't get a hint. Monty may be offline.")
    }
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

  // Tutor mode: before a mistake against Monty, say so and offer to take it back.
  const [checking, setChecking] = useState(false)
  const tutorOn = settings.tutor && !!match && !match.practice
  const tutorSays = async (loss: number, body: string): Promise<boolean> => {
    if (loss < TUTOR_LOSS) return true
    const ok = await ask({
      title: loss >= 0.16 ? 'Monty thinks that’s a blunder' : 'Monty thinks that’s a mistake',
      body,
      confirmText: 'Play it anyway',
      cancelText: 'Take it back',
    })
    setMatch((cur) => (cur && cur.game === g ? { ...cur, game: { ...cur.game, hints: (cur.game.hints ?? 0) + 1 } } : cur))
    return ok
  }
  const playIt = async (seq: Play) => {
    if (!match || !g?.dice) return
    if (tutorOn && seq !== input.forced) {
      setChecking(true)
      try {
        const ranked = await rankMoves(match, HUMAN, g.dice, 2)
        const key = positionKey(seq.position)
        const mine = ranked.find((r) => positionKey([r.board[1], r.board[0]]) === key)
        const loss = mine ? -mine.eqdiff : 0
        const ok = await tutorSays(loss, `It costs about ${loss.toFixed(3)} in equity. Monty would play ${ranked[0]?.move}.`)
        if (!ok) {
          resetMove()
          return
        }
      } catch {
        // Monty can't be asked: just play it
      } finally {
        setChecking(false)
      }
    }
    act((m) => playMove(m, seq))
  }
  const confirm = () => {
    if (input.play) playIt(input.play)
  }
  const cubeAct = async (fn: typeof double, kind: 'double' | 'take' | 'drop') => {
    if (!match || !g) return
    if (tutorOn) {
      setChecking(true)
      try {
        const doubler = kind === 'double' ? HUMAN : BOT
        const c = await evaluateCube(match, doubler, 2)
        const best = Math.min(c.doubleTake, c.doubleDrop)
        const loss =
          kind === 'double' ? Math.max(0, c.noDouble - best) : kind === 'take' ? c.doubleTake - best : c.doubleDrop - best
        const right = kind === 'double' ? 'wait and roll' : kind === 'take' ? 'pass' : 'take'
        const ok = await tutorSays(loss, `It costs about ${loss.toFixed(3)} in equity. Monty would ${right}.`)
        if (!ok) return
      } catch {
        // play it
      } finally {
        setChecking(false)
      }
    }
    act(fn)
  }
  const { autoPlaying } = useAutoPlay(input, humanMoving && !noMoves && !thinking && !checking && !error, (seq) => playIt(seq))
  const countdown = useCountdown(autoPlaying && !input.forced)
  useKeepAwake(!!match && !!g && g.phase !== 'matchOver')
  useTurnBuzz(!!g && g.turn === HUMAN && (g.phase === 'preRoll' || g.phase === 'moving') && !thinking)
  useGameMode(!!match && !reviewing && !landscape)

  // Monty's last move, shown with arrows until you move
  const lastMove: ShownMove | null = (() => {
    if (!g || g.turn !== HUMAN) return null
    const e = [...g.log].reverse().find((x) => x.action === 'move')
    return e && e.player === BOT && e.play && e.play.steps.length > 0 ? { player: 1, steps: e.play.steps } : null
  })()

  const reviewed = reviewing ? loadHistory().find((h) => h.id === reviewing) : undefined
  if (reviewed) {
    return (
      <>
        <Review
          key={reviewed.id}
          game={reviewed.game}
          matchLength={reviewed.matchLength}
          historyId={reviewed.id}
          engineOk={engineOk}
          names={reviewed.opponent ? ['You', reviewed.opponent] : reviewed.persona ? ['You', botName(reviewed)] : undefined}
          subtitle={`${reviewed.matchLength}-point match · ${formatDate(reviewed.savedAt)}${reviewed.game.hints ? ` · you used ${reviewed.game.hints} hint${reviewed.game.hints > 1 ? 's' : ''}` : ''}`}
          onClose={() => {
            setReviewing(null)
            setHistoryVersion((v) => v + 1)
          }}
        />
        {dialog}
      </>
    )
  }

  if (!match || !g || !shownPos)
    return (
      <>
        <Home
          onStart={(n, level, persona) => setMatch(newMatch(n, level, persona))}
          engineOk={engineOk}
          history={historyByMatch()}
          historyVersion={historyVersion}
          onReview={setReviewing}
          onDelete={async (id) => {
            const ok = await ask({
              title: 'Delete this match?',
              body: "Its games and reviews will be gone for good. You can't get them back.",
              confirmText: 'Delete',
              danger: true,
            })
            if (!ok) return
            deleteMatch(id)
            setHistoryVersion((v) => v + 1)
          }}
        />
        {dialog}
      </>
    )

  const [statusTitle, statusHint] = noMoves ? ['No legal moves', "You can't move, so your turn is skipped."] : statusText(match, thinking)

  const finishedGames = [...match.games, ...(g.phase === 'gameOver' || g.phase === 'matchOver' ? [g] : [])].filter(
    (x) => x.log.length > 0,
  )
  const gameId = (n: number) => `${matchIdOf(match)}:${n}`
  const thisMatch = g.phase === 'matchOver' ? historyByMatch().find((h) => h.matchId === matchIdOf(match)) : undefined
  const live = g.phase !== 'opening' && g.phase !== 'gameOver' && g.phase !== 'matchOver'
  const onAbandon = async () => {
    const ok = await ask({
      title: 'Abandon this match?',
      body: "The match ends here. You can still review the games you've played, including this one.",
      confirmText: 'Abandon match',
      danger: true,
    })
    if (!ok) return
    setMatch((cur) => (cur && cur.game.phase !== 'matchOver' ? abandonMatch(cur) : cur))
    resetMove()
  }

  const actions = (
    <>
    {g.phase === 'opening' && (
      <button className="btn primary lg block" onClick={() => act((m) => openingRoll(m))}>
        Roll to start
      </button>
    )}
    {g.phase === 'preRoll' && g.turn === HUMAN && (
      <div className="btnRow">
        <button className="btn primary lg" onClick={() => act((m) => roll(m))}>
          Roll dice
        </button>
        <button
          className="btn secondary lg"
          onClick={() => cubeAct(double, 'double')}
          disabled={!canDouble(match) || checking}
          title={whyNoDouble(match) ?? undefined}
        >
          Double to {g.cube.value * 2}
        </button>
      </div>
    )}
    {g.phase === 'preRoll' && g.turn === HUMAN && !canDouble(match) && (
      <div className="cubeNote muted">{whyNoDouble(match)}</div>
    )}
    {g.phase === 'doubled' && g.turn === BOT && (
      <div className="btnRow">
        <button className="btn primary lg" onClick={() => cubeAct(take, 'take')} disabled={checking}>
          Take
        </button>
        <button className="btn secondary lg" onClick={() => cubeAct(drop, 'drop')} disabled={checking}>
          Pass
        </button>
      </div>
    )}
    {hintable && (
      <div className="practiceHint">
        {hint ? (
          <span>
            <Icon name="bulb" /> {hint}
          </span>
        ) : (
          <button className="btn ghost sm" onClick={askHint}>
            <Icon name="bulb" /> {humanMoving ? "Show me Monty's move" : g.phase === 'doubled' ? 'Should I take?' : 'Should I double?'}
          </button>
        )}
      </div>
    )}
    {humanMoving && !noMoves && (
      <div className="btnRow">
        <button className="btn primary lg" disabled={!complete || checking || autoPlaying} onClick={confirm}>
          {checking ? 'Checking…' : autoPlaying ? (input.forced ? 'Only one move' : 'Playing…') : 'Confirm move'}
        </button>
        <button
          className="btn secondary lg undoBtn"
          disabled={partial.length === 0 || checking}
          onClick={resetMove}
          style={autoPlaying && !input.forced ? ({ '--left': countdown } as CSSProperties) : undefined}
        >
          Undo
        </button>
      </div>
    )}
    {g.phase === 'gameOver' && (
      <div className="btnRow">
        <button className="btn primary lg" onClick={() => act(nextGame)}>
          Next game
        </button>
        <button className="btn secondary lg" onClick={() => setReviewing(gameId(g.number))}>
          <Icon name="chart" /> Review
        </button>
      </div>
    )}
    {g.phase === 'matchOver' && match.practice && (
      <div className="practiceDone">
        <strong>That's the practice game done, and the course with it.</strong>
        <span>Have a look at the review to see what Monty thought of your moves, or start a proper match.</span>
        <a className="btn secondary block" href="#/learn">
          <Icon name="book" /> Back to Learn
        </a>
      </div>
    )}
    {g.phase === 'matchOver' && (
      <>
        {!match.practice && (
          <button
            className="btn primary lg block"
            onClick={() => {
              setReviewing(null)
              setMatch(newMatch(match.length, match.level, match.persona))
            }}
          >
            <Icon name="play" /> Rematch
          </button>
        )}
        <button
          className={`btn ${match.practice ? 'primary' : 'secondary'} lg block`}
          onClick={() => {
            setReviewing(null)
            setMatch(null)
          }}
        >
          New match
        </button>
        {finishedGames.length > 0 && (
          <div className="reviewLinks">
            <span className="eyebrow">Game reviews</span>
            {finishedGames.map((x) => (
              <button key={x.number} className="btn secondary block" onClick={() => setReviewing(gameId(x.number))}>
                <Icon name="chart" /> Review game {x.number}
              </button>
            ))}
          </div>
        )}
      </>
    )}
    </>
  )

  const errorAlert = error && (
    <Alert tone="danger">
      <span>{error}</span>
      <button className="btn sm secondary" onClick={() => setError(null)}>
        Retry
      </button>
    </Alert>
  )

  const board = (wide?: number) => (
    <Board
      pos={shownPos}
      dice={g.dice}
      usedFlags={usedFlags}
      diceOwner={g.dice ? g.turn : null}
      cube={g.cube}
      onCube={g.phase === 'preRoll' && g.turn === HUMAN && canDouble(match) ? () => cubeAct(double, 'double') : undefined}
      sources={input.sources}
      selected={selected}
      targets={input.targets}
      onSource={onSource}
      onTarget={onTarget}
      onQuick={input.onQuick}
      lastMove={lastMove}
      wide={wide}
      animate
      names={match.persona ? ['YOU', botName(match).toUpperCase()] : undefined}
    />
  )

  if (landscape)
    return (
      <LandscapeGame
        board={board}
        match={match}
        pips={[pipCount(shownPos[0]), pipCount(shownPos[1])]}
        live={live}
        thinking={thinking}
        status={statusTitle}
        moveText={partial.length > 0 ? stepsToText(partial) : ''}
        actions={actions}
        alerts={
          <>
            {engineOk === false && <EngineOffline />}
            {errorAlert}
          </>
        }
        onAbandon={g.phase !== 'matchOver' ? onAbandon : undefined}
        dialog={dialog}
        opponent={match.persona ? botName(match) : undefined}
        detail={match.persona ? `Game ${g.number} · vs ${opponentLabel(match)}` : undefined}
      />
    )

  return (
    <div className="shell">
      <AppBar
        engineOk={engineOk}
        crumbs={
          <>
            <strong>{match.practice ? 'Practice game' : `${match.length}-point match`}</strong>
            {!match.practice && <span>Game {g.number}</span>}
            {!match.practice && <span className="badge neutral">{match.persona ? `vs ${opponentLabel(match)}` : `${levelInfo(match.level).name} bot`}</span>}
            {g.crawford && <span className="badge neutral">Crawford</span>}
          </>
        }
      />
      <GameTopBar
        title={match.practice ? 'Practice game' : `${match.length}-point match · Game ${g.number}${g.crawford ? ' · Crawford' : ''}`}
        onAbandon={g.phase !== 'matchOver' ? onAbandon : undefined}
      />
      <main className="page play">
        <section className="boardCol">
          {engineOk === false && <EngineOffline />}
          {errorAlert}
          <div className="boardFrame">{board()}</div>
        </section>

        <aside className="sidebar">
          <PlayerCard
            player={1}
            name={botName(match)}
            meta={`${pipCount(shownPos[1])} pips`}
            score={match.score[1]}
            active={live && g.turn === BOT}
            thinking={thinking}
          />

          <div className="card control">
            <div>
              <div className="eyebrow">{live ? (g.turn === HUMAN ? 'Your move' : 'Opponent') : 'Match'}</div>
              <div className="statusText">{statusTitle}</div>
            </div>
            {statusHint && <div className="statusHint">{statusHint}</div>}
            {partial.length > 0 && <div className="moveText">{stepsToText(partial)}</div>}
            {thisMatch && thisMatch.reviewed > 0 && (
              <div className="matchAccuracy">
                <span className="eyebrow">Your match accuracy</span>
                <AccuracyBadge s={thisMatch.summary[0]} />
                <span className="muted">
                  {thisMatch.reviewed} of {thisMatch.games.length} games reviewed
                </span>
              </div>
            )}

            {actions}
          </div>

          <PlayerCard
            player={0}
            name="You"
            meta={`${pipCount(shownPos[0])} pips`}
            score={match.score[0]}
            active={live && g.turn === HUMAN}
          />

          <div className="card matchInfo">
            <span>
              <strong>{match.length}-point match</strong> · first to {match.length}
              {!match.practice && <> · {match.persona ? opponentLabel(match) : `${levelInfo(match.level).name} bot`}</>}
            </span>
            <span>Cube {g.cube.value === 1 ? 'centred' : `${g.cube.value} · ${g.cube.owner === HUMAN ? 'yours' : botName(match) + "'s"}`}</span>
          </div>

          {g.phase !== 'matchOver' && (
            <div className="sidebarFooter">
              <button className="btn ghost sm" onClick={onAbandon}>
                <Icon name="flag" /> Abandon match
              </button>
            </div>
          )}
        </aside>
      </main>
      {dialog}
    </div>
  )
}

function PuzzlePromo() {
  const progress = useProgress()
  return (
    <section className="card dailyCard">
      <div className="eyebrow">Puzzles</div>
      <div className="dailyTitle">Find the best move</div>
      <div className="muted">
        Positions from games Monty played against itself. Pick your move, then see Monty's answer and why. Your puzzle rating is <strong>{progress.rating}</strong>.
      </div>
      <DailyGoal />
      <a className="btn primary block" href="#/puzzles">
        <Icon name="puzzle" /> Solve puzzles
      </a>
    </section>
  )
}

function EngineOffline() {
  return (
    <Alert tone="warn">
      <span>
        {ENGINE_DOWN}
      </span>
    </Alert>
  )
}

function PlayerCard({
  player,
  name,
  meta,
  score,
  active,
  thinking,
}: {
  player: 0 | 1
  name: string
  meta: string
  score: number
  active: boolean
  thinking?: boolean
}) {
  return (
    <div className={`card player${active ? ' active' : ''}`}>
      <div className={`avatar p${player}`} />
      <div className="playerInfo">
        <div className="playerName">
          {name}
          {active && thinking && (
            <span className="thinking" aria-label="thinking">
              <i />
              <i />
              <i />
            </span>
          )}
          {active && !thinking && <span className="badge dot won">To play</span>}
        </div>
        <div className="playerMeta">{meta}</div>
      </div>
      <div className="playerScore" title="Match score">
        {score}
      </div>
    </div>
  )
}

function statusText(m: MatchState, thinking: boolean): [string, string] {
  const g = m.game
  const bot = botName(m)
  if (g.phase === 'matchOver' && m.abandoned) return ['Match abandoned', 'You can still review the games.']
  if (g.phase === 'matchOver') return m.winner === HUMAN ? ['You won the match!', `Final score ${m.score[0]}–${m.score[1]}.`] : [`${bot} won the match`, `Final score ${m.score[0]}–${m.score[1]}.`]
  if (g.phase === 'gameOver' && g.result) {
    const who = g.result.winner === HUMAN ? 'You win' : `${bot} wins`
    const how = g.result.dropped ? 'Double passed.' : g.result.kind === 3 ? 'Backgammon.' : g.result.kind === 2 ? 'Gammon.' : ''
    return [`${who} ${g.result.points} point${g.result.points > 1 ? 's' : ''}`, how]
  }
  if (g.phase === 'opening') return [`Game ${g.number}`, 'Roll one die each to see who starts.']
  if (thinking) return g.phase === 'doubled' ? [`${bot} is thinking about your double…`, ''] : [`${bot} is thinking…`, '']
  if (g.phase === 'doubled') return g.turn === BOT ? [`${bot} doubles to ${g.cube.value * 2}`, `Take and play on for ${g.cube.value * 2}, or pass and lose ${g.cube.value} point${g.cube.value > 1 ? 's' : ''} now.`] : ['', '']
  if (g.turn === HUMAN) {
    if (g.phase === 'preRoll') return ['Your turn', canDouble(m) ? 'Roll, or double first if you like.' : 'Roll the dice.']
    if (g.phase === 'moving') return ['Make your move', 'Tap a highlighted checker, then tap where you want it to go.']
  }
  return ['', '']
}

/** What to call the bot: Monty, or the character's first name. */
export function botName(m: { persona?: string }): string {
  return personaInfo(m.persona)?.name.split(' ').at(-1) ?? 'Monty'
}

/** "Medium", or a character's full name, for headers and history. */
function opponentLabel(m: { persona?: string; botLevel?: BotLevel; level?: BotLevel }): string {
  return personaInfo(m.persona)?.name ?? levelInfo(m.botLevel ?? m.level).name
}

function formatDate(t: number) {
  return new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function matchOutcome(h: HistoryMatch): { text: string; tone: 'won' | 'lost' | 'neutral' } {
  const [you, bot] = h.score
  if (h.timedOut !== undefined) return h.timedOut === 0 ? { text: 'Lost on time', tone: 'lost' } : { text: 'Won on time', tone: 'won' }
  if (h.abandoned) return { text: 'Abandoned', tone: 'neutral' }
  if (you >= h.matchLength) return { text: 'Won', tone: 'won' }
  if (bot >= h.matchLength) return { text: 'Lost', tone: 'lost' }
  return { text: 'In progress', tone: 'neutral' }
}

function gameResult(g: HistoryMatch['games'][number]): string {
  const r = g.game.result
  if (!r) return g.abandoned ? 'Abandoned' : 'Unfinished'
  const who = r.winner === HUMAN ? 'You won' : `${g.opponent ?? botName(g)} won`
  const how = r.dropped ? ', double passed' : r.kind === 3 ? ', backgammon' : r.kind === 2 ? ', gammon' : ''
  return `${who} ${r.points} pt${r.points > 1 ? 's' : ''}${how}`
}

const LEVEL_KEY = 'bg-coach-level'
const PERSONA_KEY = 'bg-coach-persona'

const LENGTHS: { n: number; name: string; hint: string }[] = [
  { n: 1, name: 'Single game', hint: 'About 5 minutes' },
  { n: 3, name: 'Short match', hint: 'About 15 minutes' },
  { n: 5, name: 'Standard match', hint: 'About 25 minutes' },
  { n: 7, name: 'Long match', hint: 'About 40 minutes' },
]

interface HomeProps {
  onStart: (n: number, level: BotLevel, persona?: string) => void
  engineOk: boolean | null
  history: HistoryMatch[]
  historyVersion: number
  onReview: (id: string) => void
  onDelete: (matchId: string) => void
}

function Home({ onStart, engineOk, history, onReview, onDelete }: HomeProps) {
  const [length, setLength] = useState(5)
  const [level, setLevel] = useState<BotLevel>(() => (localStorage.getItem(LEVEL_KEY) as BotLevel | null) ?? 'medium')
  const [persona, setPersona] = useState<string | undefined>(() => localStorage.getItem(PERSONA_KEY) ?? undefined)
  const chooseLevel = (l: BotLevel) => {
    setLevel(l)
    setPersona(undefined)
    localStorage.setItem(LEVEL_KEY, l)
    localStorage.removeItem(PERSONA_KEY)
  }
  const choosePersona = (id: string) => {
    setPersona(id)
    localStorage.setItem(PERSONA_KEY, id)
  }
  const picked = personaInfo(persona)
  const friends = !!useContext(AccountContext).user // friend games need the hosted server
  const won = history.filter((h) => !h.abandoned && h.score[0] >= h.matchLength).length
  const lost = history.filter((h) => !h.abandoned && h.score[1] >= h.matchLength).length
  const allReviews = history.flatMap((h) => h.games.flatMap((x) => (x.review ? [x.review.summary[0]] : [])))
  const overall = combineSummaries(allReviews)

  return (
    <div className="shell">
      <AppBar engineOk={engineOk} />
      <main className="page home">
        <div className="homeMain">
          {engineOk === false && <EngineOffline />}
          <InstallHint />
          <section className="card hero">
            <div className="eyebrow">New match</div>
            <h1>Play a match against Monty</h1>
            <p>
              When you're done, Monty goes back over your checker plays and cube decisions and shows you where you went
              wrong and what it would have done instead.
            </p>
            <div className="eyebrow pickerLabel">Match length</div>
            <div className="lengthPicker" role="radiogroup" aria-label="Match length">
              {LENGTHS.map((o) => (
                <button
                  key={o.n}
                  role="radio"
                  aria-checked={length === o.n}
                  className={`lengthOption${length === o.n ? ' selected' : ''}`}
                  onClick={() => setLength(o.n)}
                  onDoubleClick={() => onStart(o.n, level)}
                >
                  <span className="big">{o.n}</span>
                  <span className="name">{o.n === 1 ? '1 point' : `${o.n} points`}</span>
                  <span className="hint">
                    {o.name} · {o.hint}
                  </span>
                </button>
              ))}
            </div>
            <div className="eyebrow pickerLabel">Opponent strength</div>
            <div className="lengthPicker levelPicker" role="radiogroup" aria-label="Bot strength">
              {LEVELS.map((o) => (
                <button
                  key={o.id}
                  role="radio"
                  aria-checked={!picked && level === o.id}
                  className={`lengthOption${!picked && level === o.id ? ' selected' : ''}`}
                  onClick={() => chooseLevel(o.id)}
                  onDoubleClick={() => onStart(length, o.id)}
                >
                  <span className="name">{o.name}</span>
                  <span className="hint">{o.hint}</span>
                </button>
              ))}
            </div>
            <div className="eyebrow pickerLabel">Or play one of Monty's characters</div>
            <div className="lengthPicker levelPicker" role="radiogroup" aria-label="Characters">
              {PERSONAS.map((o) => (
                <button
                  key={o.id}
                  role="radio"
                  aria-checked={persona === o.id}
                  className={`lengthOption persona${persona === o.id ? ' selected' : ''}`}
                  onClick={() => choosePersona(o.id)}
                  onDoubleClick={() => onStart(length, level, o.id)}
                >
                  <span className="name">{o.name}</span>
                  <span className="hint">{o.hint}</span>
                </button>
              ))}
            </div>
            {picked && <p className="personaAbout muted">{picked.about}</p>}
            <div className="heroActions">
              <button className="btn primary lg" onClick={() => onStart(length, level, picked?.id)} disabled={engineOk === false}>
                <Icon name="play" /> Start {length}-point match · {picked ? picked.name : levelInfo(level).name}
              </button>
              <span className="muted">Played with the doubling cube and the Crawford rule.</span>
            </div>
          </section>

          {friends && <FriendsCard />}

          <section className="stats">
            <div className="card stat">
              <div className="eyebrow">Matches</div>
              <div className="value">{history.length}</div>
              <div className="sub">played</div>
            </div>
            <div className="card stat">
              <div className="eyebrow">Record</div>
              <div className="value">
                {won}–{lost}
              </div>
              <div className="sub">won–lost</div>
            </div>
            <div className="card stat">
              <div className="eyebrow">Accuracy</div>
              <div className="value">{overall.decisions ? accuracy(overall).toFixed(1) : '–'}</div>
              <div className="sub">{overall.decisions ? ratingName(performanceRating(overall)) : 'Review a game to see it'}</div>
            </div>
            <div className="card stat">
              <div className="eyebrow">Reviewed</div>
              <div className="value">{allReviews.length}</div>
              <div className="sub">games reviewed</div>
            </div>
          </section>

          <section className="card">
            <div className="cardHead">
              <h2>Match history</h2>
              <span className="muted">{history.length} {history.length === 1 ? 'match' : 'matches'}</span>
            </div>
            {history.length === 0 ? (
              <div className="empty">
                <strong>No matches yet</strong>
                Your games will show up here once you've played some, so you can go back and review them.
              </div>
            ) : (
              <div className="historyList">
                {history.map((h) => {
                  const o = matchOutcome(h)
                  return (
                    <div key={h.matchId} className="historyMatch">
                      <div className="historyHead">
                        <div>
                          <div className="title">
                            {h.matchLength}-point match · {h.opponent ? `vs ${h.opponent}` : opponentLabel(h)}
                          </div>
                          <div className="date">{formatDate(h.startedAt)}</div>
                        </div>
                        <div>
                          <span className={`badge dot ${o.tone}`}>{o.text}</span>{' '}
                          <span className="muted tabular">
                            {h.score[0]}–{h.score[1]}
                          </span>
                        </div>
                        <div>
                          {h.reviewed > 0 ? (
                            <AccuracyBadge s={h.summary[0]} />
                          ) : (
                            <span className="muted">Not reviewed</span>
                          )}
                        </div>
                        <button className="btn ghost sm icon" title="Delete match" aria-label="Delete match" onClick={() => onDelete(h.matchId)}>
                          <Icon name="trash" />
                        </button>
                      </div>
                      <div className="historyGames">
                        {h.games.map((x) => (
                          <div key={x.id} className="historyGame">
                            <span className="gname">Game {x.number}</span>
                            <span className="muted">
                              {gameResult(x)}
                              {!!x.game.hints && ` · ${x.game.hints} hint${x.game.hints > 1 ? 's' : ''}`}
                            </span>
                            <span>{x.review ? <AccuracyBadge s={x.review.summary[0]} /> : <span className="muted">Not reviewed yet</span>}</span>
                            <button className={`btn sm ${x.review ? 'secondary' : 'primary'}`} onClick={() => onReview(x.id)}>
                              {x.review ? 'Open review' : 'Review'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </div>

        <aside className="hubSide">
        <PuzzlePromo />
        <section className="card dailyCard">
          <div className="eyebrow">Analysis board</div>
          <div className="dailyTitle">Ask Monty about any position</div>
          <div className="muted">Set up a position, or paste a Position ID or XGID, and see the best move or the right cube decision. You can send a link to a friend.</div>
          <a className="btn secondary block" href="#/analyse">
            <Icon name="chart" /> Open the analysis board
          </a>
        </section>
        <section className="card howItWorks">
          <div className="eyebrow">How it works</div>
          <ol>
            <li>
              <span className="stepNum">1</span>
              <div>
                <strong>Play a match</strong>
                <span>Pick a level from Easy to Expert. Expert is Monty at full strength.</span>
              </div>
            </li>
            <li>
              <span className="stepNum">2</span>
              <div>
                <strong>Review each game</strong>
                <span>Monty checks each of your checker plays and cube decisions at 2-ply.</span>
              </div>
            </li>
            <li>
              <span className="stepNum">3</span>
              <div>
                <strong>Go through your mistakes</strong>
                <span>See the move Monty prefers and a short note on why it's better.</span>

              </div>
            </li>
          </ol>
          <div className="divider" />
          <div className="eyebrow">Move grades</div>
          <div className="legend">
            <span className="badge best">Best</span>
            <span className="badge good">Good</span>
            <span className="badge inaccuracy">Inaccuracy</span>
            <span className="badge mistake">Mistake</span>
            <span className="badge blunder">Blunder</span>
          </div>
          <p className="engineCredit">
            Monty's moves and reviews come from <a href="https://www.gnu.org/software/gnubg/" target="_blank" rel="noreferrer">GNU Backgammon</a>, which is free software.
          </p>
        </section>
        </aside>
      </main>
    </div>
  )
}
