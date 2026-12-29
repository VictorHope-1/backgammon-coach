// Friends and the ladder: the people you play, challenges, everyone's ratings, and
// finding someone to play a rated match against.
import { useEffect, useState, type FormEvent } from 'react'
import { Alert, AppBar, Icon, useConfirm } from '../components/ui'
import { navigate } from '../nav'
import { addPerson, cancelSeek, challenge, getLadder, listPeople, removePerson, seek, seekStatus, type LadderInfo, type MatchOptions, type Person } from './api'
import { loadOptions, saveOptions } from './FriendsCard'
import { clockName, describeOptions, MatchOptionsPicker } from './MatchOptions'
import { TournamentsCard } from './TournamentsCard'
import './friends.css'

export default function Friends() {
  const [people, setPeople] = useState<Person[] | null>(null)
  const [ladder, setLadder] = useState<LadderInfo | null>(null)
  const [options, setOptionsState] = useState<MatchOptions>(loadOptions)
  const setOptions = (o: MatchOptions) => {
    setOptionsState(o)
    saveOptions(o)
  }
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [challenging, setChallenging] = useState<string | null>(null)
  const [seeking, setSeeking] = useState(false)
  const [friendsOnly, setFriendsOnly] = useState(false)
  const [dialog, ask] = useConfirm()

  const refresh = () => {
    listPeople().then(setPeople).catch((e) => setError(e.message))
    getLadder().then(setLadder).catch(() => {})
  }
  useEffect(() => {
    refresh()
    seekStatus()
      .then((s) => {
        if (s.gameId) navigate({ page: 'friend', id: s.gameId })
        else setSeeking(!!s.waiting)
      })
      .catch(() => {})
  }, [])

  // while looking for an opponent, check every few seconds whether someone turned up
  useEffect(() => {
    if (!seeking) return
    const t = setInterval(() => {
      seekStatus()
        .then((s) => {
          if (s.gameId) navigate({ page: 'friend', id: s.gameId })
          else if (!s.waiting) setSeeking(false)
        })
        .catch(() => {})
      getLadder().then(setLadder).catch(() => {})
    }, 3000)
    return () => clearInterval(t)
  }, [seeking])

  const find = async (o: { length: number; clock: MatchOptions['clock'] }) => {
    setError(null)
    try {
      const r = await seek(o)
      if (r.gameId) navigate({ page: 'friend', id: r.gameId })
      else setSeeking(true)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const add = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      await addPerson(name.trim())
      setName('')
      refresh()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const sendChallenge = async (username: string) => {
    setError(null)
    try {
      const { id } = await challenge(username, options)
      navigate({ page: 'friend', id })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const friendNames = new Set((people ?? []).map((p) => p.username.toLowerCase()))
  const board = (ladder?.players ?? []).filter((p) => !friendsOnly || friendNames.has(p.username.toLowerCase()) || p.username === ladder?.you.username)
  const openSeeks = (ladder?.seeks ?? []).filter((s) => !s.mine)

  return (
    <div className="shell">
      <AppBar crumbs={<strong>Friends and ladder</strong>} />
      <main className="page friendsPage">
        {error && (
          <Alert tone="danger">
            <span>{error}</span>
          </Alert>
        )}
        <div className="friendsGrid">
          <div className="friendsCol">
            <section className="card friendsCard">
              <div>
                <div className="eyebrow">Rated match</div>
                <h2>Find an opponent</h2>
                <p className="muted">
                  Play anyone else who's looking for the same kind of match. The result changes both your ratings.
                  {ladder && (
                    <>
                      {' '}
                      Your rating is <strong>{ladder.you.rating}</strong>
                      {ladder.you.matches ? ` after ${ladder.you.matches} rated ${ladder.you.matches === 1 ? 'match' : 'matches'}` : ''}.
                    </>
                  )}
                </p>
              </div>
              {seeking ? (
                <div className="seeking">
                  <span className="spinner small" />
                  <span>Looking for someone. You can leave this page; we'll tell you when you've got a game.</span>
                  <button
                    className="btn ghost sm"
                    onClick={async () => {
                      await cancelSeek().catch(() => {})
                      setSeeking(false)
                      refresh()
                    }}
                  >
                    Stop looking
                  </button>
                </div>
              ) : (
                <>
                  <MatchOptionsPicker value={options} onChange={setOptions} showRated={false} />
                  <button className="btn primary block" onClick={() => find(options)}>
                    Find a {options.length}-point {options.clock !== 'none' ? `${clockName(options.clock).toLowerCase()} ` : ''}match
                  </button>
                </>
              )}
              {openSeeks.length > 0 && (
                <div className="friendList">
                  <div className="eyebrow">Waiting for an opponent</div>
                  {openSeeks.map((s) => (
                    <div key={s.username} className="friendRow">
                      <span className="who">
                        <strong>
                          {s.username} <span className="muted">({s.rating})</span>
                        </strong>
                        <small>{describeOptions({ ...s, rated: true })}</small>
                      </span>
                      <button className="btn primary sm" onClick={() => find({ length: s.length, clock: s.clock })}>
                        Play
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <TournamentsCard people={people} onError={setError} />

            <section className="card friendsCard">
              <div className="cardHead">
                <h2>Your friends</h2>
                <span className="muted">{people?.length ?? 0}</span>
              </div>
              <form className="joinRow plain" onSubmit={add}>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add someone by username" autoComplete="off" aria-label="Username" maxLength={20} />
                <button type="submit" className="btn secondary" disabled={!name.trim()}>
                  Add
                </button>
              </form>
              {people && people.length === 0 && <div className="empty">People you play are added here, so you can challenge them again.</div>}
              <div className="friendList">
                {people?.map((p) => (
                  <div key={p.username} className="personRow">
                    <span className="userAvatar" aria-hidden="true">
                      {p.username.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="who">
                      <strong>{p.username}</strong>
                      <small className="muted">
                        {p.ratedMatches ? `Rating ${p.rating}` : 'Not rated yet'}
                        {p.wins + p.losses > 0 ? ` · you ${p.wins}–${p.losses}` : ''}
                      </small>
                    </span>
                    <button className="btn primary sm" onClick={() => setChallenging(challenging === p.username ? null : p.username)}>
                      Challenge
                    </button>
                    <button
                      className="btn ghost sm icon"
                      aria-label={`Remove ${p.username}`}
                      title="Remove"
                      onClick={async () => {
                        const ok = await ask({ title: `Remove ${p.username}?`, body: 'They come back if you play them again.', confirmText: 'Remove' })
                        if (!ok) return
                        await removePerson(p.username).catch(() => {})
                        refresh()
                      }}
                    >
                      <Icon name="x" />
                    </button>
                    {challenging === p.username && (
                      <div className="challengeBox">
                        <MatchOptionsPicker value={options} onChange={setOptions} />
                        <button className="btn primary block" onClick={() => sendChallenge(p.username)}>
                          Challenge {p.username} to a {describeOptions(options)}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="card ladderCard">
            <div className="cardHead">
              <h2>Ladder</h2>
              <label className="ratedToggle">
                <input type="checkbox" checked={friendsOnly} onChange={(e) => setFriendsOnly(e.target.checked)} /> Friends only
              </label>
            </div>
            {board.length === 0 ? (
              <div className="empty">Nobody has played a rated match yet. Be the first.</div>
            ) : (
              <table className="alts ladderTable">
                <thead>
                  <tr>
                    <th className="num">#</th>
                    <th>Player</th>
                    <th className="num">Rating</th>
                    <th className="num">Matches</th>
                  </tr>
                </thead>
                <tbody>
                  {board.map((p, i) => (
                    <tr key={p.username} className={p.username === ladder?.you.username ? 'played' : ''}>
                      <td className="num">{i + 1}</td>
                      <td>{p.username}</td>
                      <td className="num zero">{p.rating}</td>
                      <td className="num winCol">{p.matches}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="muted ladderNote">
              Ratings start at 1500 and use the FIBS formula: beating a stronger player, or winning a longer match, gains more. New players move faster for their first few matches.
            </p>
          </section>
        </div>
      </main>
      {dialog}
    </div>
  )
}
