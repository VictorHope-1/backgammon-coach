// Decides between the sign-in screen and the app, and loads the player's saved history.
import { useEffect, useState } from 'react'
import App from './App'
import { checkAuth, signOut, type AuthState } from './account'
import { SignIn } from './components/SignIn'
import { AccountContext } from './components/ui'
import { pullHistory, setAccount } from './history'

export default function Root() {
  const [auth, setAuth] = useState<AuthState | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    checkAuth().then(setAuth)
  }, [])

  useEffect(() => {
    if (!auth) return
    let cancelled = false
    const user = auth.mode === 'signedIn' ? auth.username : null
    setAccount(user)
    const load = user ? pullHistory() : Promise.resolve()
    load.catch(() => {}).finally(() => !cancelled && setReady(true))
    return () => {
      cancelled = true
    }
  }, [auth])

  if (!auth || (auth.mode !== 'signedOut' && !ready))
    return (
      <div className="loadingScreen">
        <span className="spinner" aria-label="Loading" />
      </div>
    )
  if (auth.mode === 'signedOut') return <SignIn invite={auth.invite} onSignedIn={(username) => setAuth({ mode: 'signedIn', username })} />

  const user = auth.mode === 'signedIn' ? auth.username : null
  const onSignOut = async () => {
    await signOut()
    setReady(false)
    setAuth(await checkAuth())
  }
  return (
    <AccountContext.Provider value={{ user, onSignOut }}>
      <App key={user ?? 'local'} user={user} />
    </AccountContext.Provider>
  )
}
