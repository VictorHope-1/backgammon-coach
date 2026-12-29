// In the Android app: a note at the top when a newer version is on the download page.
import { useEffect, useState } from 'react'
import { isNativeApp, platform, siteUrl } from '../platform'

const BUILD = Number(import.meta.env.VITE_APP_BUILD ?? 0)
const DISMISS_KEY = 'bg-coach-update-dismissed'

export function UpdateNote() {
  const [newer, setNewer] = useState<{ code: number; name: string } | null>(null)
  useEffect(() => {
    if (!isNativeApp() || platform() !== 'android' || !BUILD) return
    const check = () =>
      fetch(siteUrl('/android/version.json'), { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((v: { code: number; name: string } | null) => {
          if (v && v.code > BUILD && Number(localStorage.getItem(DISMISS_KEY) ?? 0) < v.code) setNewer(v)
        })
        .catch(() => {})
    check()
    const onShow = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [])
  if (!newer) return null
  return (
    <div className="updateNote" role="status">
      {/* opening the site's address hands it to the phone's browser, which downloads the APK */}
      <a href={siteUrl('/android')}>New version ({newer.name}). Tap to update.</a>
      <button
        aria-label="Not now"
        onClick={() => {
          localStorage.setItem(DISMISS_KEY, String(newer.code))
          setNewer(null)
        }}
      >
        ×
      </button>
    </div>
  )
}
