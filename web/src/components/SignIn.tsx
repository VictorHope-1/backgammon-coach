// Sign-in and invite-code sign-up for the hosted app.
import { useState, type FormEvent } from 'react'
import { signIn, signUp } from '../account'
import { Alert, Logo } from './ui'

export function SignIn({ invite, onSignedIn }: { invite: boolean; onSignedIn: (username: string) => void }) {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const u = mode === 'in' ? await signIn(username, password) : await signUp(username, password, code)
      onSignedIn(u)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="authScreen">
      <form className="card authCard" onSubmit={submit}>
        <div className="authBrand">
          <Logo size={40} />
          <div>
            <div className="authTitle">Backgammon Coach</div>
            <div className="authSub">Play gnubg, then go back over your games and see what you missed.</div>
          </div>
        </div>
        <h1 className="authHeading">{mode === 'in' ? 'Sign in' : 'Create your account'}</h1>
        <label className="field">
          <span>Username</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </label>
        <label className="field">
          <span>PIN</span>
          <input
            type="password"
            inputMode="numeric"
            className="pinInput"
            value={password}
            onChange={(e) => setPassword(mode === 'up' ? e.target.value.replace(/\D/g, '').slice(0, 4) : e.target.value)}
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            pattern={mode === 'up' ? '[0-9]{4}' : undefined}
            maxLength={mode === 'up' ? 4 : 200}
            placeholder="4 numbers"
            title={mode === 'up' ? 'Exactly 4 numbers' : undefined}
            required
          />
          {mode === 'up' && <small>Pick 4 numbers you'll remember. After 5 wrong tries the account locks for a while.</small>}
        </label>
        {mode === 'up' && (
          <label className="field">
            <span>Invite code</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" required />
          </label>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
        <button type="submit" className="btn primary lg block" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}
        </button>
        {invite && (
          <p className="authSwitch">
            {mode === 'in' ? 'Have an invite code?' : 'Already have an account?'}{' '}
            <button type="button" className="linkBtn" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setError(null) }}>
              {mode === 'in' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
        )}
      </form>
    </div>
  )
}
