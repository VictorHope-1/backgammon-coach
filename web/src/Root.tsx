// Decides between the sign-in screen and the app, and loads the player's saved history.
import { lazy, Suspense, useEffect, useState } from 'react'
import App from './App'
import { checkAuth, lastUser, signOut, type AuthState } from './account'
import { SignIn } from './components/SignIn'
import { PageSkeleton } from './components/Skeleton'
import { UpdateNote } from './components/UpdateNote'
import { AccountContext } from './components/ui'
import { pullHistory, setAccount } from './history'
import { useRoute } from './nav'
import { doneToday, getProgress, setPuzzleAccount, useProgress } from './puzzles/progress'
import { decide, getLearn, setLearnAccount, useLearn } from './learn/progress'
import { loadHistory } from './history'
import { listenForReminderTaps, syncReminders } from './settings/reminders'
import { useSettings } from './settings/store'
import { useResume } from './resume'

// Pages other than Play load when first opened, so the app starts faster.
const AccountPage = lazy(() => import('./components/AccountPage'))
const Puzzles = lazy(() => import('./puzzles/Puzzles'))
const Learn = lazy(() => import('./learn/Learn'))
const Welcome = lazy(() => import('./learn/Learn').then((m) => ({ default: m.Welcome })))
const Admin = lazy(() => import('./components/Admin'))
const Progress = lazy(() => import('./progress/Progress'))
const Analysis = lazy(() => import('./analysis/Analysis'))
const Friends = lazy(() => import('./friends/Friends'))
const FriendGame = lazy(() => import('./friends/FriendGame'))
const JoinGame = lazy(() => import('./friends/JoinGame'))
const Tournament = lazy(() => import('./friends/Tournament'))
const SettingsPage = lazy(() => import('./settings/Settings'))
const Trainers = lazy(() => import('./trainers/Trainers'))

listenForReminderTaps()

/** How long to wait for the server at start-up before going ahead with what's on this device. */
const START_WAIT_MS = 1500

export default function Root() {
  // Someone who was signed in last time starts straight away; the server is asked in
  // the background and the sign-in screen only shows if it says they've been signed out.
  const [auth, setAuth] = useState<AuthState | null>(() => {
    const last = lastUser()
    return last ? { mode: 'signedIn', username: last } : null
  })
  const [ready, setReady] = useState(false)
  const route = useRoute()
  const learn = useLearn()
  const settings = useSettings()
  const progress = useProgress()
  const today = doneToday(progress)
  useResume()

  useEffect(() => {
    checkAuth().then((a) =>
      setAuth((was) =>
        was?.mode === 'signedIn' && a.mode === 'signedIn' && was.username === a.username && !!was.admin === !!a.admin ? was : a,
      ),
    )
  }, [])

  const userKey = auth ? (auth.mode === 'signedIn' ? auth.username : auth.mode) : null
  useEffect(() => {
    if (!userKey) return
    let cancelled = false
    const user = auth?.mode === 'signedIn' ? auth.username : null
    setAccount(user)
    const load = Promise.all([user ? pullHistory() : Promise.resolve(), setPuzzleAccount(user), setLearnAccount(user)]).catch(() => {})
    const done = () => {
      // Players who have already played or solved puzzles don't need the beginner welcome.
      if (!getLearn().decided && (loadHistory().length > 0 || Object.keys(getProgress().first).length > 0)) decide()
      if (!cancelled) setReady(true)
    }
    // don't keep a slow or sleeping server between the player and the board
    const wait = setTimeout(done, START_WAIT_MS)
    load.finally(() => {
      clearTimeout(wait)
      done()
    })
    return () => {
      cancelled = true
      clearTimeout(wait)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userKey])

  useEffect(() => {
    syncReminders()
  }, [settings.reminderAt, settings.dailyGoal, today])

  if (!auth || (auth.mode !== 'signedOut' && !ready)) return <PageSkeleton />
  if (auth.mode === 'signedOut')
    return (
      <SignIn
        invite={auth.invite}
        gameCode={route.page === 'join' ? route.code : undefined}
        onSignedIn={() => checkAuth().then(setAuth)}
      />
    )

  const user = auth.mode === 'signedIn' ? auth.username : null
  const admin = auth.mode === 'signedIn' && !!auth.admin
  const onSignOut = async () => {
    await signOut()
    setReady(false)
    setAuth(await checkAuth())
  }
  return (
    <AccountContext.Provider value={{ user, admin, onSignOut }}>
      <UpdateNote />
      <Suspense fallback={<PageSkeleton />}>
      {route.page === 'play' || ((route.page === 'friend' || route.page === 'join' || route.page === 'friends') && !user) ? (
        <App key={user ?? 'local'} user={user} />
      ) : route.page === 'friend' && user ? (
        <FriendGame key={route.id} id={route.id} />
      ) : route.page === 'join' && user ? (
        <JoinGame code={route.code} />
      ) : route.page === 'account' && user ? (
        <AccountPage
          onDeleted={async () => {
            location.hash = '#/'
            setReady(false)
            setAuth(await checkAuth())
          }}
        />
      ) : route.page === 'settings' ? (
        <SettingsPage />
      ) : route.page === 'tournament' && user ? (
        <Tournament key={route.id} id={route.id} />
      ) : route.page === 'trainer' ? (
        <Trainers route={route} />
      ) : route.page === 'admin' ? (
        <Admin />
      ) : route.page === 'progress' ? (
        <Progress />
      ) : route.page === 'friends' && user ? (
        <Friends />
      ) : route.page === 'analyse' ? (
        <Analysis key={route.code ?? ""} code={route.code} />
      ) : route.page === 'learn' || route.page === 'lesson' ? (
        <Learn route={route} />
      ) : (
        <Puzzles route={route} />
      )}
      {!learn.decided && (route.page === 'play' || route.page === 'puzzles' || route.page === 'library' || route.page === 'puzzle') && <Welcome />}
      </Suspense>
    </AccountContext.Provider>
  )
}
