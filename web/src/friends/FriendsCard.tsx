// "Play a friend" on the Play page: send an invite, join with a code, and pick up
// games that are still going.
import { useEffect, useState, type FormEvent } from 'react'
import { Alert } from '../components/ui'
import { navigate } from '../nav'
import { createFriendGame, joinFriendGame, listFriendGames, type FriendGameSummary } from './api'
import './friends.css'
import { Reminders } from './Reminders'

const LENGTHS = [1, 3, 5, 7]

export function FriendsCard() {
  const [length, setLength] = useState(5)
  const [code, setCode] = useState('')
  const [games, setGames] = useState<FriendGameSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    listFriendGames()
      .then((list) => setGames(list.filter((g) => !g.over && !g.abandoned)))
      .catch(() => {})
  }, [])

  const invite = async () => {
    setBusy(true)
    setError(null)
    try {
      const g = await createFriendGame(length)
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

  return (
    <section className="card friendsCard">
      <div>
        <div className="eyebrow">Play a friend</div>
        <h2>Send a friend a link and play them here</h2>
      </div>
      <div className="friendLengths" role="radiogroup" aria-label="Match length">
        {LENGTHS.map((n) => (
          <button key={n} role="radio" aria-checked={length === n} className={length === n ? 'selected' : ''} onClick={() => setLength(n)}>
            {n} pt
          </button>
        ))}
      </div>
      <button className="btn primary block" disabled={busy} onClick={invite}>
        Invite a friend to a {length}-point match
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
      {games.length > 0 && (
        <div className="friendList">
          {games.map((g) => (
            <a key={g.id} className="friendRow" href={`#/friend/${g.id}`}>
              <span className="who">
                <strong>{g.waiting ? 'Waiting for a friend' : `vs ${g.opponent}`}</strong>
                <small>
                  {g.length}-point match{g.waiting ? ` · code ${g.code}` : ` · ${g.score[0]}–${g.score[1]}`}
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
