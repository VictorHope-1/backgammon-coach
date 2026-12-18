// A match against a friend. The server holds the match; this screen shows it from
// your side (you are always player 0 here) and sends your actions back.
import { useEffect, useMemo, useRef, useState } from 'react'
import '../App.css'
import { Board, type ShownMove } from '../components/Board'
import { GameTopBar, useGameMode } from '../components/GameTopBar'
import { useAutoPlay, useCountdown, useKeepAwake, useTurnBuzz } from '../useGameFeel'
import type { CSSProperties } from 'react'
import { LandscapeGame, useLandscapePhone } from '../components/LandscapeGame'
import { Review } from '../components/Review'
import { Alert, AppBar, Icon, useConfirm } from '../components/ui'
import { engineHealthy } from '../engine'
import { canDouble, type MatchState } from '../game/match'
import { matchFor, needsAction, timeLeft, type Clock, type OnlineAction, type OnlineGameView } from '../game/online'
import { pipCount, stepsToText, type Play } from '../game/rules'
import { recordMatch } from '../history'
import { navigate } from '../nav'
import { useMoveInput } from '../useMoveInput'
import { ApiError, cancelInvite, declineGame, eventsUrl, getFriendGame, sendAction, sendChat, startRematch } from './api'
import { Chat } from './Chat'
import { clockName } from './MatchOptions'
import { InvitePanel } from './InvitePanel'

const NO_MOVE_PAUSE_MS = 1500

export default function FriendGame({ id }: { id: string }) {
  const [view, setView] = useState<OnlineGameView | null>(null)
  const [gone, setGone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [connected, setConnected] = useState(true)
  const [busy, setBusy] = useState(false)
  const [reviewing, setReviewing] = useState<number | null>(null)
  const [engineOk, setEngineOk] = useState<boolean | null>(null)
  const [dialog, ask] = useConfirm()
  const landscape = useLandscapePhone()
  const versionRef = useRef(-1)
  // server time minus this device's time, so the clock doesn't depend on the phone's clock
  const offset = useRef(0)

  const accept = (v: OnlineGameView) => {
    if (v.version < versionRef.current) return
    versionRef.current = v.version
    if (v.now) offset.current = v.now - Date.now()
    setView(v)
  }
  const now = useNow(!!view?.clock && view.clock.running !== null) + offset.current

  useEffect(() => {
    engineHealthy().then(setEngineOk)
  }, [])

  // Live updates. The browser reconnects by itself if the connection drops, for
  // example while the server wakes up; the server sends the latest state each time.
  // (Root gives this screen a new key for each game, so state starts fresh.)
  useEffect(() => {
    getFriendGame(id)
      .then(accept)
      .catch((e: ApiError) => setGone(e.message))
    const es = new EventSource(eventsUrl(id))
    es.onopen = () => setConnected(true)
    es.onmessage = (e) => accept(JSON.parse(e.data) as OnlineGameView)
    es.addEventListener('gone', () => {
      setGone('This invite was cancelled.')
      es.close()
    })
    es.onerror = () => setConnected(false)
    return () => es.close()
  }, [id])

  const seat = view?.seat ?? 0
  const opponentName = view ? (view.players[seat === 0 ? 1 : 0] ?? 'Your friend') : 'Your friend'
  const match: MatchState | null = useMemo(
    () => (view ? { ...matchFor(view.match, view.seat), opponent: view.players[view.seat === 0 ? 1 : 0] ?? undefined } : null),
    [view],
  )
  const waiting = !!view && view.players[1] === null
  const g = match?.game
  const myMoving = !!g && !waiting && g.phase === 'moving' && g.turn === 0 && !!g.dice

  const input = useMoveInput(g?.pos ?? null, g?.dice ?? null, myMoving)
  const { partial, selected, shownPos, complete, noMoves, usedFlags, onSource, onTarget } = input
  const resetMove = input.reset

  // Keep finished games in your history, so you can review them later.
  useEffect(() => {
    if (match && !waiting) recordMatch(match)
  }, [match, waiting])

  const yourTurn = !!match && !waiting && !view?.abandonedBy && g?.phase !== 'matchOver' && needsAction(match, 0)
  useEffect(() => {
    const before = document.title
    document.title = yourTurn ? `Your move · ${opponentName}` : `${opponentName} · Gammonly`
    return () => {
      document.title = before
    }
  }, [yourTurn, opponentName])

  const act = async (action: OnlineAction) => {
    if (!view || busy) return
    setBusy(true)
    setError(null)
    try {
      accept(await sendAction(view.id, view.version, action))
      resetMove()
    } catch (e) {
      const err = e as ApiError
      if (err.game) accept(err.game)
      resetMove()
      // someone else's action got there first: the board has already updated
      if (err.status !== 409 || (action.type !== 'start' && action.type !== 'next')) setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  // With no legal moves, show the dice briefly, then pass the turn.
  const version = view?.version
  useEffect(() => {
    if (!noMoves || version === undefined) return
    const t = setTimeout(() => act({ type: 'move', steps: [] }), NO_MOVE_PAUSE_MS)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noMoves, version])

  const playMove = (p: Play) => act({ type: 'move', steps: p.steps.map((s) => ({ from: s.from, to: s.to })) })
  const { autoPlaying } = useAutoPlay(input, myMoving && !noMoves && !busy, playMove)
  const countdown = useCountdown(autoPlaying && !input.forced)
  const playing = !!match && !waiting && !view?.abandonedBy && g?.phase !== 'matchOver'
  useKeepAwake(playing)
  useTurnBuzz(yourTurn)
  useGameMode(playing && !landscape && reviewing === null)

  // their last move, shown with arrows until you move
  const lastMove: ShownMove | null = (() => {
    if (!g || g.turn !== 0) return null
    const e = [...g.log].reverse().find((x) => x.action === 'move')
    return e && e.player === 1 && e.play && e.play.steps.length > 0 ? { player: 1, steps: e.play.steps } : null
  })()

  // clocks are kept by seat; this screen shows you as player 0
  const clockFor = (p: 0 | 1) => (view?.clock ? clockText(view.clock, p === 0 ? seat : seat === 0 ? 1 : 0, now) : '')

  if (gone)
    return (
      <div className="shell">
        <AppBar />
        <main className="page">
          <section className="card friendNotice">
            <h1>Game not found</h1>
            <p className="muted">{gone}</p>
            <a className="btn primary" href="#/">
              Back to Play
            </a>
          </section>
        </main>
      </div>
    )

  if (!view || !match || !g || !shownPos)
    return (
      <div className="loadingScreen">
        <span className="spinner" aria-label="Loading" />
      </div>
    )

  const matchId = match.id ?? `friend-${view.id}`
  const finishedGames = [...match.games, ...(g.phase === 'gameOver' || g.phase === 'matchOver' ? [g] : [])].filter((x) => x.log.length > 0)
  const reviewedGame = reviewing !== null ? finishedGames.find((x) => x.number === reviewing) : undefined
  if (reviewedGame)
    return (
      <Review
        key={reviewedGame.number}
        game={reviewedGame}
        matchLength={match.length}
        historyId={`${matchId}:${reviewedGame.number}`}
        engineOk={engineOk}
        names={['You', opponentName]}
        subtitle={`${match.length}-point match against ${opponentName}`}
        onClose={() => setReviewing(null)}
      />
    )

  if (waiting)
    return (
      <div className="shell">
        <AppBar crumbs={<strong>{match.length}-point match</strong>} />
        <main className="page">
          <InvitePanel
            code={view.code}
            length={match.length}
            onCancel={async () => {
              const ok = await ask({
                title: 'Cancel this invite?',
                body: "The link and code will stop working. You can always send a new one.",
                confirmText: 'Cancel invite',
                danger: true,
              })
              if (!ok) return
              try {
                await cancelInvite(view.id)
                navigate({ page: 'play' })
              } catch (e) {
                setError((e as Error).message)
              }
            }}
          />
          {error && <Alert tone="danger">{error}</Alert>}
        </main>
        {dialog}
      </div>
    )

  const abandoned = view.abandonedBy !== undefined
  const live = !abandoned && g.phase !== 'opening' && g.phase !== 'gameOver' && g.phase !== 'matchOver'
  const opponentHere = view.online[seat === 0 ? 1 : 0]
  const [statusTitle, statusHint] = noMoves ? ['No legal moves', "You can't move, so your turn is skipped."] : statusText(match, opponentName, view)

  const onAbandon = async () => {
    const ok = await ask({
      title: 'Abandon this match?',
      body: `The match ends for both of you. You and ${opponentName} can still review the games you've played.`,
      confirmText: 'Abandon match',
      danger: true,
    })
    if (ok) act({ type: 'abandon' })
  }

  const actions = (
    <>
      {g.phase === 'opening' && !abandoned && (
        <button className="btn primary lg block" disabled={busy} onClick={() => act({ type: 'start' })}>
          Roll to start
        </button>
      )}
      {view.version === 0 && g.number === 1 && g.phase === 'opening' && (
        <button
          className="btn ghost sm"
          disabled={busy}
          onClick={async () => {
            const ok = await ask({
              title: seat === 1 ? `Turn down ${opponentName}'s challenge?` : 'Take back this challenge?',
              body: "The match is cancelled and nothing counts.",
              confirmText: seat === 1 ? 'Decline' : 'Take it back',
              danger: true,
            })
            if (!ok) return
            await declineGame(view.id).catch(() => {})
            navigate({ page: 'play' })
          }}
        >
          {seat === 1 ? 'Decline the challenge' : 'Cancel the match'}
        </button>
      )}
      {g.phase === 'preRoll' && g.turn === 0 && (
        <div className="btnRow">
          <button className="btn primary lg" disabled={busy} onClick={() => act({ type: 'roll' })}>
            Roll dice
          </button>
          {canDouble(match) && (
            <button className="btn secondary lg" disabled={busy} onClick={() => act({ type: 'double' })}>
              Double to {g.cube.value * 2}
            </button>
          )}
        </div>
      )}
      {g.phase === 'doubled' && g.turn === 1 && (
        <div className="btnRow">
          <button className="btn primary lg" disabled={busy} onClick={() => act({ type: 'take' })}>
            Take
          </button>
          <button className="btn secondary lg" disabled={busy} onClick={() => act({ type: 'drop' })}>
            Pass
          </button>
        </div>
      )}
      {myMoving && !noMoves && (
        <div className="btnRow">
          <button className="btn primary lg" disabled={!complete || busy || autoPlaying} onClick={() => input.play && playMove(input.play)}>
            {autoPlaying ? (input.forced ? 'Only one move' : 'Playing…') : 'Confirm move'}
          </button>
          <button
            className="btn secondary lg undoBtn"
            disabled={partial.length === 0 || (autoPlaying && !!input.forced)}
            onClick={resetMove}
            style={autoPlaying && !input.forced ? ({ '--left': countdown } as CSSProperties) : undefined}
          >
            Undo
          </button>
        </div>
      )}
      {g.phase === 'gameOver' && !abandoned && (
        <div className="btnRow">
          <button className="btn primary lg" disabled={busy} onClick={() => act({ type: 'next' })}>
            Next game
          </button>
          <button className="btn secondary lg" onClick={() => setReviewing(g.number)}>
            <Icon name="chart" /> Review
          </button>
        </div>
      )}
      {(g.phase === 'matchOver' || abandoned) && view.ratingChange && view.rated && (
        <div className="ratingResult">
          Rating {view.ratingChange[seat] >= 0 ? '+' : '−'}
          {Math.abs(view.ratingChange[seat]).toFixed(1)}
        </div>
      )}
      {(g.phase === 'matchOver' || abandoned) && view.tournament && (
        <a className="btn primary lg block" href={`#/tournament/${view.tournament.id}`}>
          Back to {view.tournament.name}
        </a>
      )}
      {(g.phase === 'matchOver' || abandoned) && !view.tournament && (
        <>
          {view.rematchId ? (
            <a className="btn primary lg block" href={`#/friend/${view.rematchId}`}>
              <Icon name="play" /> Go to the rematch
            </a>
          ) : (
            <button
              className="btn primary lg block"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  const { id: next } = await startRematch(view.id)
                  navigate({ page: 'friend', id: next })
                } catch (e) {
                  setError((e as Error).message)
                  setBusy(false)
                }
              }}
            >
              <Icon name="play" /> Rematch
            </button>
          )}
          <a className="btn secondary lg block" href="#/">
            Back to Play
          </a>
          {finishedGames.length > 0 && (
            <div className="reviewLinks">
              <span className="eyebrow">Game reviews</span>
              {finishedGames.map((x) => (
                <button key={x.number} className="btn secondary block" onClick={() => setReviewing(x.number)}>
                  <Icon name="chart" /> Review game {x.number}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </>
  )

  const alerts = (
    <>
      {!connected && <Alert tone="warn">Lost the connection. Trying again…</Alert>}
      {error && (
        <Alert tone="danger">
          <span>{error}</span>
          <button className="btn sm secondary" onClick={() => setError(null)}>
            OK
          </button>
        </Alert>
      )}
    </>
  )

  const board = (wide?: number) => (
    <Board
      pos={shownPos}
      dice={g.dice}
      usedFlags={usedFlags}
      diceOwner={g.dice ? g.turn : null}
      cube={g.cube}
      sources={input.sources}
      selected={selected}
      targets={input.targets}
      onSource={onSource}
      onTarget={onTarget}
      onQuick={input.onQuick}
      lastMove={lastMove}
      wide={wide}
      animate
      names={['YOU', opponentName.length > 9 ? opponentName.slice(0, 8) + '…' : opponentName]}
    />
  )

  const canAbandon = !abandoned && g.phase !== 'matchOver'

  if (landscape)
    return (
      <LandscapeGame
        board={board}
        match={match}
        pips={[pipCount(shownPos[0]), pipCount(shownPos[1])]}
        live={live}
        thinking={false}
        status={statusTitle}
        moveText={partial.length > 0 ? stepsToText(partial) : ''}
        actions={actions}
        alerts={alerts}
        onAbandon={canAbandon ? onAbandon : undefined}
        dialog={dialog}
        opponent={opponentName}
        detail={`Game ${g.number} · vs ${opponentName}`}
      />
    )

  return (
    <div className="shell">
      <AppBar
        crumbs={
          <>
            <strong>{match.length}-point match</strong>
            <span>Game {g.number}</span>
            <span className="badge neutral">vs {opponentName}</span>
            {g.crawford && <span className="badge neutral">Crawford</span>}
          </>
        }
      />
      <GameTopBar title={`${match.length}-point match vs ${opponentName} · Game ${g.number}`} onAbandon={canAbandon ? onAbandon : undefined} />
      <main className="page play">
        <section className="boardCol">
          {alerts}
          <div className="boardFrame">{board()}</div>
        </section>

        <aside className="sidebar">
          <PlayerCard
            player={1}
            name={opponentName}
            meta={`${pipCount(shownPos[1])} pips${opponentHere ? '' : ' · not here right now'}`}
            clock={clockFor(1)}
            score={match.score[1]}
            active={live && g.turn === 1}
          />

          <div className="card control">
            <div>
              <div className="eyebrow">{live ? (g.turn === 0 ? 'Your move' : 'Their move') : 'Match'}</div>
              <div className="statusText">{statusTitle}</div>
            </div>
            {statusHint && <div className="statusHint">{statusHint}</div>}
            {partial.length > 0 && <div className="moveText">{stepsToText(partial)}</div>}
            {actions}
          </div>

          <PlayerCard player={0} name="You" meta={`${pipCount(shownPos[0])} pips`} score={match.score[0]} active={live && g.turn === 0} clock={clockFor(0)} />

          <div className="card matchInfo">
            <span>
              <strong>{match.length}-point match</strong> · first to {match.length} · vs {opponentName}
              {view.rated && <span className="rated"> · rated</span>}
              {view.clock && <> · {clockName(view.clock.control)} clock</>}
            </span>
            <span>Cube {g.cube.value === 1 ? 'centred' : `${g.cube.value} · ${g.cube.owner === 0 ? 'yours' : opponentName + "'s"}`}</span>
          </div>

          <Chat
            messages={(view.chat ?? []).map((c) => ({ ...c, seat: c.seat === seat ? 0 : 1 }))}
            names={['You', opponentName]}
            onSend={async (t) => {
              accept(await sendChat(view.id, t))
            }}
          />

          {canAbandon && (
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

function PlayerCard({ player, name, meta, score, active, clock }: { player: 0 | 1; name: string; meta: string; score: number; active: boolean; clock?: string }) {
  return (
    <div className={`card player${active ? ' active' : ''}`}>
      <div className={`avatar p${player}`} />
      <div className="playerInfo">
        <div className="playerName">
          {name}
          {active && <span className="badge dot won">To play</span>}
        </div>
        <div className="playerMeta">
          {meta}
          {clock && (
            <>
              {' · '}
              <span className={`clockText${clock.startsWith('0:') && active ? ' low' : ''}`}>{clock}</span>
            </>
          )}
        </div>
      </div>
      <div className="playerScore" title="Match score">
        {score}
      </div>
    </div>
  )
}

/** Re-render every half second while a clock is running. */
function useNow(running: boolean): number {
  const [t, setT] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const i = setInterval(() => setT(Date.now()), 500)
    return () => clearInterval(i)
  }, [running])
  return running ? t : Date.now()
}

function fmt(ms: number): string {
  const s = Math.ceil(ms / 1000)
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** "1:42", with the free time left this turn while it's running: "1:42 +6s". Daily clocks show the time left for the move. */
function clockText(c: Clock, seat: 0 | 1, now: number): string {
  const t = timeLeft(c, seat, now)
  if (c.control === 'daily') return c.running === seat ? `${fmt(t.delay)} to move` : 'a day a move'
  return c.running === seat && t.delay > 0 ? `${fmt(t.reserve)} +${Math.ceil(t.delay / 1000)}s` : fmt(t.reserve)
}

function statusText(m: MatchState, opp: string, v: OnlineGameView): [string, string] {
  const g = m.game
  const score = `Final score ${m.score[0]}–${m.score[1]}.`
  if (m.timedOut !== undefined) return m.timedOut === 0 ? ['You ran out of time', `${opp} wins the match.`] : [`${opp} ran out of time`, 'You win the match.']
  if (v.abandonedBy !== undefined)
    return [v.abandonedBy === v.seat ? 'You abandoned the match' : `${opp} abandoned the match`, 'You can still review the games.']
  if (g.phase === 'matchOver') {
    const again = v.rematchId ? ` A rematch is ready.` : ''
    return m.winner === 0 ? ['You won the match!', score + again] : [`${opp} won the match`, score + again]
  }
  if (g.phase === 'gameOver' && g.result) {
    const who = g.result.winner === 0 ? 'You win' : `${opp} wins`
    const how = g.result.dropped ? 'Double passed.' : g.result.kind === 3 ? 'Backgammon.' : g.result.kind === 2 ? 'Gammon.' : ''
    return [`${who} ${g.result.points} point${g.result.points > 1 ? 's' : ''}`, `${how} Either of you can start the next game.`.trim()]
  }
  if (g.phase === 'opening') return [`Game ${g.number}`, 'Either of you can roll. Higher die goes first.']
  if (g.phase === 'doubled')
    return g.turn === 1
      ? [`${opp} doubles to ${g.cube.value * 2}`, `Take and play on for ${g.cube.value * 2}, or pass and lose ${g.cube.value} point${g.cube.value > 1 ? 's' : ''} now.`]
      : [`You doubled to ${g.cube.value * 2}`, `Waiting for ${opp} to take or pass.`]
  if (g.turn === 0) {
    const last = g.log.at(-1)
    const theirMove = last?.action === 'move' && last.player === 1 && last.play ? `${opp} played ${stepsToText(last.play.steps)}. ` : ''
    if (g.phase === 'preRoll') return ['Your turn', theirMove + (canDouble(m) ? 'Roll, or double first if you like.' : 'Roll the dice.')]
    return ['Make your move', 'Tap a highlighted checker, then tap where you want it to go.']
  }
  if (g.phase === 'preRoll') return [`${opp}'s turn`, `Waiting for ${opp} to roll.`]
  return [`${opp} is moving`, '']
}
