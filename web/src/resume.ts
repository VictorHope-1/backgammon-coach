// Reopen the app where you left it. Browsers keep the address on reload, but the
// phone app starts from the front page, so the last page is kept here too.
import { useEffect } from 'react'
import { isNativeApp } from './platform'

// only the phone app and the installed web app: a website visit to the front page should land there
const installed = () => isNativeApp() || (typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches)

const KEY = 'bg-coach-last-page'
const FRESH_MS = 12 * 3600 * 1000
// pages that make sense to come back to; one-off links like #/join aren't
const KEEP = /^#\/(friend|tournament|puzzles|learn|progress|friends|analyse|train|settings)(\/|$)/

/** Where to go at start-up, if the app opened on the front page. Exported for tests. */
export function resumeTarget(hash: string, saved: string | null, now = Date.now()): string | null {
  if (hash && hash !== '#/' && hash !== '#') return null
  if (!saved) return null
  try {
    const { h, at } = JSON.parse(saved) as { h: string; at: number }
    return now - at < FRESH_MS && KEEP.test(h) ? h : null
  } catch {
    return null
  }
}

let restored = false // once per app start
export function useResume() {
  if (!restored && installed()) {
    restored = true
    try {
      const to = resumeTarget(location.hash, localStorage.getItem(KEY))
      if (to) history.replaceState(null, '', to)
    } catch {
      // storage blocked
    }
  }
  useEffect(() => {
    const save = () => {
      try {
        localStorage.setItem(KEY, JSON.stringify({ h: location.hash || '#/', at: Date.now() }))
      } catch {
        // ignore
      }
    }
    save()
    window.addEventListener('hashchange', save)
    document.addEventListener('visibilitychange', save)
    return () => {
      window.removeEventListener('hashchange', save)
      document.removeEventListener('visibilitychange', save)
    }
  }, [])
}
