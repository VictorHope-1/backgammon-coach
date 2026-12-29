// Your account: how you sign in (PIN, password, passkeys), a copy of your data,
// and deleting the account.
import { useContext, useEffect, useState, type FormEvent } from 'react'
import {
  addPasskey,
  changeSecret,
  deleteAccount,
  getAccount,
  passkeysAvailable,
  removePasskey,
  secretOk,
  type AccountInfo,
} from '../account'
import { isNativeApp, siteUrl } from '../platform'
import { AccountContext, Alert, AppBar, useConfirm } from './ui'
import './account.css'

const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export default function AccountPage({ onDeleted }: { onDeleted: () => void }) {
  const { onSignOut, admin } = useContext(AccountContext)
  const [info, setInfo] = useState<AccountInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [dialog, ask] = useConfirm()

  useEffect(() => {
    getAccount().then(setInfo).catch((e) => setError(e.message))
  }, [])

  const add = async () => {
    setError(null)
    setNote(null)
    try {
      const list = await addPasskey()
      if (list && info) {
        setInfo({ ...info, passkeys: list })
        setNote('Passkey added. Next time, tap "Sign in with a passkey".')
      }
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const remove = async (id: string, name: string) => {
    const ok = await ask({ title: `Remove ${name}?`, body: "You won't be able to sign in with it any more.", confirmText: 'Remove', danger: true })
    if (!ok) return
    try {
      const r = await removePasskey(id)
      if (info) setInfo({ ...info, passkeys: r.passkeys })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className="shell">
      <AppBar crumbs={<strong>Your account</strong>} />
      <main className="page accountPage">
        {error && <Alert tone="danger">{error}</Alert>}
        {note && <Alert tone="info">{note}</Alert>}
        {!info ? (
          !error && <div className="empty">Loading…</div>
        ) : (
          <>
            <section className="card accountCard">
              <h2>{info.username}</h2>
              <p className="muted">Joined {day(info.joined)}.</p>
              <div className="row">
                <a className="btn secondary" href="#/settings">
                  Settings
                </a>
                {admin && (
                  <a className="btn secondary" href="#/admin">
                    Admin
                  </a>
                )}
                <button className="btn secondary" onClick={onSignOut}>
                  Sign out
                </button>
              </div>
            </section>

            <section className="card accountCard">
              <h2>Passkeys</h2>
              <p>
                A passkey lets you sign in with your fingerprint, face or phone lock instead of typing anything. It's
                safer than a PIN because there's nothing to guess or steal.
              </p>
              {info.passkeys.length > 0 && (
                <div className="passkeyList">
                  {info.passkeys.map((p) => (
                    <div key={p.id} className="passkeyRow">
                      <span>
                        <strong>{p.name}</strong>
                        <small>
                          Added {day(p.created)}
                          {p.lastUsed ? `, last used ${day(p.lastUsed)}` : ''}
                        </small>
                      </span>
                      <button className="btn ghost sm" onClick={() => remove(p.id, p.name)}>
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {passkeysAvailable() ? (
                <button className="btn primary" onClick={add}>
                  Add a passkey on this device
                </button>
              ) : (
                <p className="muted">This browser can't make passkeys. Try Chrome, Safari or Edge on your phone.</p>
              )}
            </section>

            <SecretCard info={info} onChanged={(secret) => setInfo({ ...info, secret })} />

            <section className="card accountCard">
              <h2>Your data</h2>
              <p>
                We keep your games and reviews, puzzle and lesson progress, friends, chat in friend games and your rating.
                Nothing is sold or shared. <a href={siteUrl('/privacy.html')} target="_blank" rel="noopener">Read the privacy notice</a>.
              </p>
              {isNativeApp() ? (
                <p className="muted">To download a copy of it, sign in on the website and open this page there.</p>
              ) : (
                <a className="btn secondary" href="/api/account/export" download>
                  Download a copy
                </a>
              )}
            </section>

            <DeleteCard username={info.username} onDeleted={onDeleted} />
          </>
        )}
      </main>
      {dialog}
    </div>
  )
}

function SecretCard({ info, onChanged }: { info: AccountInfo; onChanged: (s: 'pin' | 'password') => void }) {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [wantPassword, setWantPassword] = useState(info.secret === 'pin')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!secretOk(next) || (wantPassword ? next.length < 10 : !/^[0-9]{4}$/.test(next))) {
      setError(wantPassword ? 'Make your password at least 10 characters.' : 'Your PIN must be exactly 4 numbers.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const r = await changeSecret(current, next)
      onChanged(r.secret)
      setDone(r.secret === 'password' ? "Done. You'll sign in with your new password." : "Done. You'll sign in with your new PIN.")
      setOpen(false)
      setCurrent('')
      setNext('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card accountCard">
      <h2>{info.secret === 'pin' ? 'PIN' : 'Password'}</h2>
      <p>
        {info.secret === 'pin'
          ? "You sign in with a 4-digit PIN. That's fine between friends, but a password is much harder to guess."
          : 'You sign in with a password.'}{' '}
        Changing it signs you out on your other devices.
      </p>
      {done && <Alert tone="info">{done}</Alert>}
      {!open ? (
        <div className="row">
          <button className="btn secondary" onClick={() => { setOpen(true); setWantPassword(info.secret === 'pin'); setDone(null) }}>
            {info.secret === 'pin' ? 'Switch to a password' : 'Change password'}
          </button>
          {info.secret === 'pin' && (
            <button className="btn ghost" onClick={() => { setOpen(true); setWantPassword(false); setDone(null) }}>
              Change PIN
            </button>
          )}
        </div>
      ) : (
        <form className="secretForm" onSubmit={submit}>
          <label className="field">
            <span>Current {info.secret === 'pin' ? 'PIN' : 'password'}</span>
            <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
          </label>
          <label className="field">
            <span>New {wantPassword ? 'password' : 'PIN'}</span>
            <input
              type="password"
              inputMode={wantPassword ? undefined : 'numeric'}
              value={next}
              onChange={(e) => setNext(wantPassword ? e.target.value : e.target.value.replace(/\D/g, '').slice(0, 4))}
              autoComplete="new-password"
              placeholder={wantPassword ? '10 characters or more' : '4 numbers'}
              required
            />
            <small>
              <button type="button" className="linkBtn" onClick={() => { setWantPassword(!wantPassword); setNext('') }}>
                {wantPassword ? 'Use a PIN instead' : 'Use a password instead'}
              </button>
            </small>
          </label>
          {error && <Alert tone="danger">{error}</Alert>}
          <div className="row">
            <button type="submit" className="btn primary" disabled={busy}>
              Save
            </button>
            <button type="button" className="btn ghost" onClick={() => { setOpen(false); setError(null) }}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

function DeleteCard({ username, onDeleted }: { username: string; onDeleted: () => void }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const matches = typed.trim().toLowerCase() === username.toLowerCase()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await deleteAccount(typed.trim())
      onDeleted()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <section className="card accountCard dangerCard">
      <h2>Delete your account</h2>
      <p>
        This deletes your account and everything we hold for it straight away, including games with friends. It can't be
        undone.
      </p>
      {!open ? (
        <div>
          <button className="btn danger" onClick={() => setOpen(true)}>
            Delete my account
          </button>
        </div>
      ) : (
        <form className="secretForm" onSubmit={submit}>
          <label className="field">
            <span>Type your username, {username}, to confirm</span>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="off" />
          </label>
          {error && <Alert tone="danger">{error}</Alert>}
          <div className="row">
            <button type="submit" className="btn danger" disabled={!matches || busy}>
              Delete it for good
            </button>
            <button type="button" className="btn ghost" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
