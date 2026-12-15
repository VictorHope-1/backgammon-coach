// Admin page (#/admin): every account on the app, for usernames listed in the
// server's ADMIN_USERS. The server checks this too; the page only hides itself.
import { useEffect, useState } from 'react'
import { AppBar } from './ui'

interface Account {
  username: string
  joined: number
  games: number
  lastActive: number | null
}

const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const time = (ms: number) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function Admin({ allowed }: { allowed: boolean }) {
  const [accounts, setAccounts] = useState<Account[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!allowed) return
    fetch('/api/admin/accounts', { credentials: 'same-origin' })
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 403 ? 'Your account isn’t an admin.' : `Couldn’t load accounts (${r.status}).`)
        return (await r.json()) as { accounts: Account[] }
      })
      .then((d) => setAccounts(d.accounts))
      .catch((e: Error) => setError(e.message))
  }, [allowed])

  const weekAgo = Date.now() - 7 * 86400_000
  const activeThisWeek = accounts?.filter((a) => (a.lastActive ?? 0) > weekAgo).length ?? 0

  return (
    <div className="shell">
      <AppBar />
      <main className="page adminPage">
        {!allowed ? (
          <section className="card stat">
            <h1>Admin</h1>
            <p className="muted">This page is only for the app’s admin.</p>
          </section>
        ) : error ? (
          <section className="card stat">
            <h1>Admin</h1>
            <p className="muted">{error}</p>
          </section>
        ) : !accounts ? (
          <div className="loadingScreen">
            <span className="spinner" aria-label="Loading" />
          </div>
        ) : (
          <>
            <div className="adminStats">
              <div className="card stat">
                <div className="eyebrow">Accounts</div>
                <div className="value">{accounts.length}</div>
              </div>
              <div className="card stat">
                <div className="eyebrow">Used in the last 7 days</div>
                <div className="value">{activeThisWeek}</div>
              </div>
              <div className="card stat">
                <div className="eyebrow">Games saved</div>
                <div className="value">{accounts.reduce((n, a) => n + a.games, 0)}</div>
              </div>
            </div>
            <section className="card adminTableWrap">
              <table className="adminTable">
                <thead>
                  <tr>
                    <th>Username</th>
                    <th>Joined</th>
                    <th>Games</th>
                    <th>Last used</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((a) => (
                    <tr key={a.username}>
                      <td>{a.username}</td>
                      <td>{day(a.joined)}</td>
                      <td>{a.games}</td>
                      <td>{a.lastActive ? time(a.lastActive) : <span className="muted">Not yet</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}
      </main>
    </div>
  )
}
