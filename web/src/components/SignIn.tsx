// Sign-in and invite-code sign-up for the hosted app.
import { useEffect, useState, type FormEvent } from 'react'
import { signIn, signUp } from '../account'
import { inviteInfo, type InviteInfo } from '../friends/api'
import { Alert, Logo } from './ui'

interface Props {
  invite: boolean
  /** Set when a friend opened a game invite link (#/join/<code>). */
  gameCode?: string
  onSignedIn: (username: string) => void
}

export function SignIn({ invite, gameCode, onSignedIn }: Props) {
  const [mode, setMode] = useState<'in' | 'up'>(gameCode ? 'up' : 'in')
  // A friend's open game invite stands in for the invite code.
  const [game, setGame] = useState<InviteInfo | null>(null)
  useEffect(() => {
    if (gameCode) inviteInfo(gameCode).then(setGame).catch(() => {})
  }, [gameCode])
  const viaGame = !!game?.open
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
      const u = mode === 'in' ? await signIn(username, password) : await signUp(username, password, code, viaGame ? gameCode : undefined)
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
        {game && (
          <div className="authInvite">
            {game.open
              ? `${game.host} has invited you to a game. ${mode === 'up' ? "Make an account to play. You don't need an invite code." : 'Sign in to play.'}`
              : `${game.host}'s invite has been used or has run out. Ask them for a new one.`}
          </div>
        )}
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
        {mode === 'up' && !viaGame && (
          <label className="field">
            <span>Invite code</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" required />
          </label>
        )}
        {error && <Alert tone="danger">{error}</Alert>}
        <button type="submit" className="btn primary lg block" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}
        </button>
        {(invite || viaGame) && (
          <p className="authSwitch">
            {mode === 'in' ? (viaGame ? 'New here?' : 'Have an invite code?') : 'Already have an account?'}{' '}
            <button type="button" className="linkBtn" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setError(null) }}>
              {mode === 'in' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
        )}
      </form>
    </div>
  )
}
