// "Install the app" card: a one-tap install button where the browser offers one
// (Android Chrome, desktop Chrome and Edge), instructions on iPhone and iPad.
import { useEffect, useState } from 'react'

interface InstallEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: string }>
}

const DISMISS_KEY = 'bg-coach-install-dismissed'
let deferred: InstallEvent | null = null
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferred = e as InstallEvent
})

const standalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export function InstallHint() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(deferred)
  const [hidden, setHidden] = useState(() => standalone() || localStorage.getItem(DISMISS_KEY) === '1')

  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault()
      deferred = e as InstallEvent
      setPrompt(deferred)
    }
    window.addEventListener('beforeinstallprompt', on)
    return () => window.removeEventListener('beforeinstallprompt', on)
  }, [])

  if (hidden || (!prompt && !isIos())) return null
  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, '1')
    setHidden(true)
  }
  return (
    <div className="card installHint">
      <img src="/icon-192.png" alt="" width={40} height={40} />
      <div className="installText">
        <strong>Put Backgammon Coach on your home screen</strong>
        {prompt ? (
          <span>It opens full screen like an app, and puzzles work offline.</span>
        ) : (
          <span>
            In Safari, tap the Share button, then <b>Add to Home Screen</b>. It opens full screen like an app, and puzzles work offline.
          </span>
        )}
      </div>
      <div className="installActions">
        {prompt && (
          <button
            className="btn primary sm"
            onClick={async () => {
              await prompt.prompt()
              await prompt.userChoice
              deferred = null
              setPrompt(null)
              setHidden(true)
            }}
          >
            Install
          </button>
        )}
        <button className="btn ghost sm" onClick={dismiss}>
          Not now
        </button>
      </div>
    </div>
  )
}
