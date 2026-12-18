// One tournament (#/tournament/<id>): the bracket for a knockout, or the table and
// fixtures for a round robin. Matches are ordinary friend games; tap one to play it.
import { useEffect, useState } from 'react'
import { Alert, AppBar, Icon, useConfirm } from '../components/ui'
import { href } from '../nav'
import { cancelTournament, getTournament, type TournamentMatch, type TournamentView } from './api'
import { clockName } from './MatchOptions'
import './friends.css'

export default function Tournament({ id }: { id: string }) {
  const [t, setT] = useState<TournamentView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dialog, ask] = useConfirm()
  useEffect(() => {
    let live = true
    const load = () =>
      getTournament(id)
        .then((v) => live && setT(v))
        .catch((e) => live && setError((e as Error).message))
    load()
    // results come in as friends finish their matches
    const timer = setInterval(() => document.visibilityState === 'visible' && load(), 15_000)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [id])

  const callOff = async () => {
    const ok = await ask({ title: 'Call off the tournament?', body: 'Matches already going carry on as normal games.', confirmText: 'Call it off', danger: true })
    if (!ok || !t) return
    try {
      setT(await cancelTournament(t.id))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="shell">
      <AppBar
        crumbs={<strong>{t?.name ?? 'Tournament'}</strong>}
        actions={
          <a className="btn ghost sm" href={href({ page: 'friends' })}>
            <Icon name="back" /> Friends
          </a>
        }
      />
      <main className="page tournamentPage">
        {error && <Alert tone="danger">{error}</Alert>}
        {!t && !error && <div className="skel skelCard" />}
        {t && (
          <>
            <section className="card tourHead">
              <div className="eyebrow">{t.format === 'knockout' ? 'Knockout' : 'Round robin'}</div>
              <h1>{t.name}</h1>
              <p className="muted">
                {t.players.length} players · {t.length}-point matches{t.clock !== 'none' ? ` · ${clockName(t.clock).toLowerCase()}` : ''} · set up by {t.owner}
              </p>
              {t.status === 'done' && t.winner && (
                <div className="tourWinner">
                  <Icon name="fire" size={18} /> {t.winner} won it
                </div>
              )}
              {t.status === 'cancelled' && <div className="muted">This tournament was called off.</div>}
              {t.status === 'running' && <YourNext t={t} />}
            </section>
            {t.format === 'knockout' ? <Bracket t={t} /> : <League t={t} />}
            {t.isOwner && t.status === 'running' && (
              <button className="btn ghost sm tourCancel" onClick={callOff}>
                Call off the tournament
              </button>
            )}
          </>
        )}
      </main>
      {dialog}
    </div>
  )
}

function YourNext({ t }: { t: TournamentView }) {
  const m = t.matches.find((x) => x.yours && !x.winner && x.gameId)
  if (!m) return <p className="muted">You've no match to play right now. You'll get a notification when your next one is ready.</p>
  return (
    <a className="btn primary lg" href={href({ page: 'friend', id: m.gameId! })}>
      <Icon name="play" /> Play your match
    </a>
  )
}

const roundName = (r: number, rounds: number) => (r === rounds ? 'Final' : r === rounds - 1 ? 'Semi-finals' : r === rounds - 2 ? 'Quarter-finals' : `Round ${r}`)

function MatchBox({ m }: { m: TournamentMatch | undefined }) {
  if (!m) return <div className="tourMatch empty">To be decided</div>
  const line = (name: string | null, pts: number | undefined, won: boolean) => (
    <div className={`tourLine${won ? ' won' : ''}${m.winner && !won ? ' lost' : ''}`}>
      <span>{name ?? (m.bye ? 'Bye' : '?')}</span>
      {pts !== undefined && <span className="tourPts">{pts}</span>}
    </div>
  )
  const body = (
    <>
      {line(m.a, m.score?.[0], !!m.winner && m.winner === m.a)}
      {line(m.b, m.score?.[1], !!m.winner && m.winner === m.b)}
    </>
  )
  return m.gameId ? (
    <a className={`tourMatch${m.yours ? ' yours' : ''}`} href={href({ page: 'friend', id: m.gameId })}>
      {body}
    </a>
  ) : (
    <div className="tourMatch">{body}</div>
  )
}

function Bracket({ t }: { t: TournamentView }) {
  const rounds = Array.from({ length: t.rounds }, (_, i) => i + 1)
  return (
    <section className="card bracket" aria-label="Bracket">
      <div className="bracketCols">
        {rounds.map((r) => {
          const slots = 2 ** (t.rounds - r)
          return (
            <div key={r} className="bracketCol">
              <div className="eyebrow">{roundName(r, t.rounds)}</div>
              <div className="bracketSlots">
                {Array.from({ length: slots }, (_, s) => (
                  <MatchBox key={s} m={t.matches.find((m) => m.round === r && m.slot === s)} />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function League({ t }: { t: TournamentView }) {
  return (
    <>
      <section className="card">
        <table className="alts">
          <thead>
            <tr>
              <th className="num">#</th>
              <th>Player</th>
              <th className="num">Played</th>
              <th className="num">Won</th>
              <th className="num">Points</th>
            </tr>
          </thead>
          <tbody>
            {t.table?.map((r, i) => (
              <tr key={r.username}>
                <td className="num">{i + 1}</td>
                <td>{r.username}</td>
                <td className="num winCol">{r.played}</td>
                <td className="num zero">{r.wins}</td>
                <td className="num winCol">{r.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted ladderNote">Most wins comes first. If two players are level, whoever won their match goes above; after that it's points won.</p>
      </section>
      <section className="card tourFixtures">
        {Array.from({ length: t.rounds }, (_, i) => i + 1).map((r) => (
          <div key={r} className="tourRound">
            <div className="eyebrow">Round {r}</div>
            <div className="tourRoundMatches">
              {t.matches
                .filter((m) => m.round === r)
                .map((m) => (
                  <MatchBox key={m.slot} m={m} />
                ))}
            </div>
          </div>
        ))}
      </section>
    </>
  )
}
