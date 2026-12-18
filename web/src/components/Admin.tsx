// Admin page (#/admin): how many accounts the hosted app has, and what each one has done.
// Only usernames listed in the server's ADMIN_USERS setting can load it.
import { apiFetch } from '../platform'
import { useEffect, useState } from 'react'
import { AppBar } from './ui'

interface AdminUser {
  username: string
  joined: number
  games: number
  puzzleRating: number | null
  puzzlesTried: number
  lessonsDone: number
  lastActive: number | null
}

type State = { kind: 'loading' } | { kind: 'error'; text: string } | { kind: 'ok'; users: AdminUser[]; at: number }

const dateFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const when = (t: number | null) => (t ? dateFmt.format(new Date(t)) : '–')

export default function Admin() {
  const [state, setState] = useState<State>({ kind: 'loading' })

  useEffect(() => {
    apiFetch('/api/admin')
      .then(async (r) => {
        if (r.status === 403) return setState({ kind: 'error', text: "This page is only for the app's admin." })
        if (!r.ok) return setState({ kind: 'error', text: `Couldn't load accounts (error ${r.status}).` })
        const data = (await r.json()) as { users: AdminUser[] }
        setState({ kind: 'ok', users: data.users, at: Date.now() })
      })
      .catch(() => setState({ kind: 'error', text: "Couldn't reach the server. Are you online?" }))
  }, [])

  const users = state.kind === 'ok' ? state.users : []
  const weekAgo = (state.kind === 'ok' ? state.at : 0) - 7 * 24 * 3600 * 1000
  const activeWeek = users.filter((u) => (u.lastActive ?? 0) > weekAgo).length
  const newWeek = users.filter((u) => u.joined > weekAgo).length

  return (
    <div className="shell">
      <AppBar crumbs={<strong>Admin</strong>} />
      <main className="page adminPage">
        <h1>Accounts</h1>
        {state.kind === 'loading' && <span className="spinner" aria-label="Loading" />}
        {state.kind === 'error' && <p className="muted">{state.text}</p>}
        {state.kind === 'ok' && (
          <>
            <div className="stats">
              <div className="card stat">
                <div className="sub">Accounts</div>
                <div className="value" data-testid="account-count">
                  {users.length}
                </div>
              </div>
              <div className="card stat">
                <div className="sub">Active this week</div>
                <div className="value">{activeWeek}</div>
              </div>
              <div className="card stat">
                <div className="sub">New this week</div>
                <div className="value">{newWeek}</div>
              </div>
              <div className="card stat">
                <div className="sub">Games played</div>
                <div className="value">{users.reduce((a, u) => a + u.games, 0)}</div>
              </div>
            </div>
            <div className="card adminTable">
              <table>
                <thead>
                  <tr>
                    <th>Username</th>
                    <th>Joined</th>
                    <th>Last active</th>
                    <th className="num">Games</th>
                    <th className="num">Puzzles</th>
                    <th className="num">Rating</th>
                    <th className="num">Lessons</th>
                  </tr>
                </thead>
                <tbody>
                  {[...users].reverse().map((u) => (
                    <tr key={u.username}>
                      <td>{u.username}</td>
                      <td>{when(u.joined)}</td>
                      <td>{when(u.lastActive)}</td>
                      <td className="num">{u.games}</td>
                      <td className="num">{u.puzzlesTried}</td>
                      <td className="num">{u.puzzleRating ?? '–'}</td>
                      <td className="num">{u.lessonsDone}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
