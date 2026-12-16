// Opening an invite link (#/join/<code>) while signed in.
import { useEffect, useState } from 'react'
import { Alert, AppBar } from '../components/ui'
import { navigate } from '../nav'
import { inviteInfo, joinFriendGame, type InviteInfo } from './api'
import './friends.css'

export default function JoinGame({ code }: { code: string }) {
  const [info, setInfo] = useState<InviteInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    inviteInfo(code)
      .then(async (i) => {
        // your own invite, or a game you're already in: go straight to it
        if (i.mine) {
          const { id } = await joinFriendGame(code)
          navigate({ page: 'friend', id })
        } else setInfo(i)
      })
      .catch((e: Error) => setError(e.message))
  }, [code])

  const join = async () => {
    setBusy(true)
    setError(null)
    try {
      const { id } = await joinFriendGame(code)
      navigate({ page: 'friend', id })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }


  return (
    <div className="shell">
      <AppBar />
      <main className="page">
        <section className="card friendNotice">
          {!info && !error && <span className="spinner" aria-label="Loading" />}
          {info && (
            <>
              <h1>{info.host} wants a game</h1>
              <p className="muted">
                {info.length === 1 ? 'A single game.' : `A ${info.length}-point match, played with the doubling cube.`}
                {info.open ? '' : " This invite has been used or has run out, so ask them for a new one."}
              </p>
              {info.open && (
                <button className="btn primary lg" disabled={busy} onClick={join}>
                  Join {info.host}'s game
                </button>
              )}
            </>
          )}
          {error && <Alert tone="danger">{error}</Alert>}
          <a className="btn ghost sm" href="#/">
            Back to Play
          </a>
        </section>
      </main>
    </div>
  )
}
