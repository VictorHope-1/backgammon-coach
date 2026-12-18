// "Play a friend" on the Play page: send an invite, join with a code, answer
// challenges and pick up games that are still going.
import { useEffect, useState, type FormEvent } from 'react'
import { Alert, Icon } from '../components/ui'
import { navigate } from '../nav'
import { createFriendGame, declineGame, joinFriendGame, listFriendGames, type FriendGameSummary, type MatchOptions } from './api'
import { clockName, MatchOptionsPicker } from './MatchOptions'
import './friends.css'
import { Reminders } from './Reminders'

const OPTIONS_KEY = 'bg-coach-friend-options'

export function loadOptions(): MatchOptions {
  try {
    return { length: 5, clock: 'none', rated: true, ...JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? '{}') }
  } catch {
    return { length: 5, clock: 'none', rated: true }
  }
}
export const saveOptions = (o: MatchOptions) => localStorage.setItem(OPTIONS_KEY, JSON.stringify(o))

export function FriendsCard() {
  const [options, setOptionsState] = useState<MatchOptions>(loadOptions)
  const setOptions = (o: MatchOptions) => {
    setOptionsState(o)
    saveOptions(o)
  }
  const [code, setCode] = useState('')
  const [games, setGames] = useState<FriendGameSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = () =>
    listFriendGames()
      .then((list) => setGames(list.filter((g) => !g.over && !g.abandoned)))
      .catch(() => {})
  useEffect(() => {
    refresh()
  }, [])

  const invite = async () => {
    setBusy(true)
    setError(null)
    try {
      const g = await createFriendGame(options)
      navigate({ page: 'friend', id: g.id })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  const join = async (e: FormEvent) => {
    e.preventDefault()
    if (!code.trim()) return
    setBusy(true)
    setError(null)
    try {
      const { id } = await joinFriendGame(code)
      navigate({ page: 'friend', id })
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const challenges = games.filter((g) => g.challenge)
  const going = games.filter((g) => !g.challenge)

  return (
    <section className="card friendsCard">
      <div className="friendsHead">
        <div>
          <div className="eyebrow">Play a person</div>
          <h2>Send a friend a link and play them here</h2>
        </div>
        <a className="btn secondary sm" href="#/friends">
          <Icon name="list" /> Friends and ladder
        </a>
      </div>
      {challenges.length > 0 && (
        <div className="friendList">
          {challenges.map((g) => (
            <div key={g.id} className="friendRow challengeRow">
              <span className="who">
                <strong>{g.opponent} challenged you</strong>
                <small>
                  {g.length}-point match{g.clock !== 'none' ? ` · ${clockName(g.clock)}` : ''}
                  {g.rated ? ' · rated' : ''}
                </small>
              </span>
              <a className="btn primary sm" href={`#/friend/${g.id}`}>
                Play
              </a>
              <button
                className="btn ghost sm"
                onClick={async () => {
                  await declineGame(g.id).catch(() => {})
                  refresh()
                }}
              >
                Decline
              </button>
            </div>
          ))}
        </div>
      )}
      <MatchOptionsPicker value={options} onChange={setOptions} />
      <button className="btn primary block" disabled={busy} onClick={invite}>
        Invite a friend to a {options.length}-point match
      </button>
      <div className="friendDivider" />
      <form className="joinRow" onSubmit={join}>
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Got a code? Type it here" maxLength={12} autoComplete="off" aria-label="Join code" />
        <button type="submit" className="btn secondary" disabled={busy || !code.trim()}>
          Join
        </button>
      </form>
      {error && <Alert tone="danger">{error}</Alert>}
      <Reminders compact />
      {going.length > 0 && (
        <div className="friendList">
          {going.map((g) => (
            <a key={g.id} className="friendRow" href={`#/friend/${g.id}`}>
              <span className="who">
                <strong>{g.waiting ? 'Waiting for a friend' : `vs ${g.opponent}`}</strong>
                <small>
                  {g.length}-point match{g.waiting ? ` · code ${g.code}` : ` · ${g.score[0]}–${g.score[1]}`}
                  {g.clock !== 'none' ? ` · ${clockName(g.clock)}` : ''}
                  {g.rated ? ' · rated' : ''}
                  {g.challengeSent ? ' · challenge sent' : ''}
                </small>
              </span>
              {g.yourTurn ? <span className="badge dot won">Your turn</span> : !g.waiting && <span className="muted">Their turn</span>}
            </a>
          ))}
        </div>
      )}
    </section>
  )
}
