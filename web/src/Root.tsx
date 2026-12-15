// Decides between the sign-in screen and the app, and loads the player's saved history.
import { useEffect, useState } from 'react'
import App from './App'
import { checkAuth, signOut, type AuthState } from './account'
import { SignIn } from './components/SignIn'
import { AccountContext } from './components/ui'
import { pullHistory, setAccount } from './history'
import { useRoute } from './nav'
import Puzzles from './puzzles/Puzzles'
import { getProgress, setPuzzleAccount } from './puzzles/progress'
import Learn, { Welcome } from './learn/Learn'
import Admin from './components/Admin'
import { decide, getLearn, setLearnAccount, useLearn } from './learn/progress'
import { loadHistory } from './history'

export default function Root() {
  const [auth, setAuth] = useState<AuthState | null>(null)
  const [ready, setReady] = useState(false)
  const route = useRoute()
  const learn = useLearn()

  useEffect(() => {
    checkAuth().then(setAuth)
  }, [])

  useEffect(() => {
    if (!auth) return
    let cancelled = false
    const user = auth.mode === 'signedIn' ? auth.username : null
    setAccount(user)
    const load = Promise.all([user ? pullHistory() : Promise.resolve(), setPuzzleAccount(user), setLearnAccount(user)])
    load
      .catch(() => {})
      .finally(() => {
        // Players who have already played or solved puzzles don't need the beginner welcome.
        if (!getLearn().decided && (loadHistory().length > 0 || Object.keys(getProgress().first).length > 0)) decide()
        if (!cancelled) setReady(true)
      })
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
  if (auth.mode === 'signedOut') return <SignIn invite={auth.invite} onSignedIn={() => checkAuth().then(setAuth)} />

  const user = auth.mode === 'signedIn' ? auth.username : null
  const admin = auth.mode === 'signedIn' && !!auth.admin
  const onSignOut = async () => {
    await signOut()
    setReady(false)
    setAuth(await checkAuth())
  }
  return (
    <AccountContext.Provider value={{ user, admin, onSignOut }}>
      {route.page === 'admin' ? (
        <Admin allowed={admin} />
      ) : route.page === 'play' ? (
        <App key={user ?? 'local'} user={user} />
      ) : route.page === 'learn' || route.page === 'lesson' ? (
        <Learn route={route} />
      ) : (
        <Puzzles route={route} />
      )}
      {!learn.decided && route.page !== 'lesson' && route.page !== 'learn' && route.page !== 'admin' && <Welcome />}
    </AccountContext.Provider>
  )
}
