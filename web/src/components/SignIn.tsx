// Sign-in and invite-code sign-up for the hosted app.
import { useEffect, useState, type FormEvent } from 'react'
import { passkeysAvailable, secretOk, signIn, signInWithPasskey, signUp } from '../account'
import { siteUrl } from '../platform'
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
  // sign-up: a 4-digit PIN by default, or a longer password if they'd rather
  const [usePassword, setUsePassword] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (mode === 'up' && !secretOk(password)) {
      setError(usePassword ? 'Make your password at least 10 characters.' : 'Your PIN must be exactly 4 numbers.')
      return
    }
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

  const passkey = async () => {
    setBusy(true)
    setError(null)
    try {
      const u = await signInWithPasskey()
      if (u) onSignedIn(u)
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
            <div className="authTitle">Gammonly</div>
            <div className="authSub">Play Monty, then go back over your games and see what you missed.</div>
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
        {mode === 'in' ? (
          <label className="field">
            <span>PIN or password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              maxLength={200}
              required
            />
          </label>
        ) : (
          <label className="field">
            <span>{usePassword ? 'Password' : 'PIN'}</span>
            <input
              type="password"
              inputMode={usePassword ? undefined : 'numeric'}
              className={usePassword ? undefined : 'pinInput'}
              value={password}
              onChange={(e) => setPassword(usePassword ? e.target.value : e.target.value.replace(/\D/g, '').slice(0, 4))}
              autoComplete="new-password"
              maxLength={usePassword ? 200 : 4}
              placeholder={usePassword ? '10 characters or more' : '4 numbers'}
              required
            />
            <small>
              {usePassword
                ? 'A few words strung together is easy to remember and hard to guess.'
                : "Pick 4 numbers you'll remember. After 5 wrong tries the account locks for a while."}{' '}
              <button type="button" className="linkBtn" onClick={() => { setUsePassword(!usePassword); setPassword('') }}>
                {usePassword ? 'Use a PIN instead' : 'Use a password instead'}
              </button>
            </small>
          </label>
        )}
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
        {mode === 'in' && passkeysAvailable() && (
          <button type="button" className="btn secondary lg block passkeyBtn" onClick={passkey} disabled={busy}>
            Sign in with a passkey
          </button>
        )}
        {(invite || viaGame) && (
          <p className="authSwitch">
            {mode === 'in' ? (viaGame ? 'New here?' : 'Have an invite code?') : 'Already have an account?'}{' '}
            <button type="button" className="linkBtn" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setError(null) }}>
              {mode === 'in' ? 'Create an account' : 'Sign in'}
            </button>
          </p>
        )}
        <p className="authSwitch">
          <a href={siteUrl('/privacy.html')} target="_blank" rel="noopener">
            Privacy
          </a>
        </p>
      </form>
    </div>
  )
}
