// Shared UI building blocks: app bar, engine status, icons, confirm dialog.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useEngineSource } from '../engine'
import { useRoute } from '../nav'
import { setSound, useSound } from '../sound'

/** Signed-in player on the hosted app (null when running locally), shown in the app bar. */
export const AccountContext = createContext<{ user: string | null; admin?: boolean; onSignOut: () => void }>({ user: null, onSignOut: () => {} })

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <path d="M7 6 L12 6 L9.5 18 Z" fill="#0f1115" opacity="0.85" />
      <path d="M20 26 L25 26 L22.5 14 Z" fill="#0f1115" opacity="0.85" />
      <circle cx="21.5" cy="9.5" r="4" fill="#f7f3ea" />
      <circle cx="10.5" cy="22.5" r="4" fill="#0f1115" />
    </svg>
  )
}

export function EngineStatus({ ok }: { ok: boolean | null }) {
  const source = useEngineSource()
  const local = ok === true && source === 'offline'
  const state = ok === null ? 'checking' : local ? 'local' : ok ? 'online' : 'offline'
  const text = ok === null ? 'Connecting to engine' : local ? 'No signal: offline engine' : ok ? 'Engine online' : 'Engine offline'
  return (
    <span className={`engineStatus ${state}`} title={text} aria-label={text}>
      <span className="dot" />
      <span className="engineText">{text}</span>
    </span>
  )
}

export function AppBar({ engineOk, crumbs, actions }: { engineOk?: boolean | null; crumbs?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="appbar">
      <div className="appbarLeft">
        <a href="#/" className="brandLink" aria-label="Gammonly home">
          <Logo />
          <span className="brand">Gammonly</span>
        </a>
        <MainNav />
        {crumbs && <span className="crumbs">{crumbs}</span>}
      </div>
      <div className="appbarRight">
        {actions}
        <SoundToggle />
        <a className="btn ghost sm icon settingsLink" href="#/settings" title="Settings" aria-label="Settings">
          <Icon name="gear" size={18} />
        </a>
        {engineOk !== undefined && <EngineStatus ok={engineOk} />}
        <UserMenu />
      </div>
    </header>
  )
}

/** Play / Puzzles tabs: in the app bar on wide screens, a bottom tab bar on phones. */
function MainNav() {
  const route = useRoute()
  const section =
    route.page === 'admin' || route.page === 'account' || route.page === 'settings'
      ? 'admin'
      : route.page === 'play' || route.page === 'friend' || route.page === 'join' || route.page === 'analyse' || route.page === 'friends' || route.page === 'tournament'
        ? 'play'
        : route.page === 'learn' || route.page === 'lesson' || route.page === 'trainer'
          ? 'learn'
          : route.page === 'progress'
            ? 'progress'
            : 'puzzles'
  const tab = (id: string, href: string, icon: 'play' | 'puzzle' | 'book' | 'chart', label: string) => (
    <a href={href} className={section === id ? 'on' : ''} aria-current={section === id ? 'page' : undefined}>
      <Icon name={icon} size={18} /> <span>{label}</span>
    </a>
  )
  const links = (
    <>
      {tab('play', '#/', 'play', 'Play')}
      {tab('puzzles', '#/puzzles', 'puzzle', 'Puzzles')}
      {tab('learn', '#/learn', 'book', 'Learn')}
      {tab('progress', '#/progress', 'chart', 'Progress')}
    </>
  )
  return (
    <>
      <nav className="mainNav" aria-label="Main">
        {links}
      </nav>
      {/* outside the app bar: its backdrop blur would pin a fixed bar to the header */}
      {createPortal(
        <nav className="tabBar" aria-label="Main">
          {links}
        </nav>,
        document.body,
      )}
    </>
  )
}

export function SoundToggle() {
  const on = useSound()
  return (
    <button
      className="btn ghost sm icon soundToggle"
      onClick={() => setSound(!on)}
      aria-pressed={on}
      title={on ? 'Sound on' : 'Sound off'}
      aria-label={on ? 'Turn sound off' : 'Turn sound on'}
    >
      <Icon name={on ? 'sound' : 'mute'} size={18} />
    </button>
  )
}

function UserMenu() {
  const { user, admin, onSignOut } = useContext(AccountContext)
  if (!user) return null
  return (
    <span className="userMenu">
      <a className="userLink" href="#/account" title="Your account">
        <span className="userAvatar" aria-hidden="true">
          {user.slice(0, 1).toUpperCase()}
        </span>
        <span className="userName">{user}</span>
      </a>
      {admin && (
        <a className="btn sm ghost" href="#/admin">
          Admin
        </a>
      )}
      <button className="btn sm ghost signOutBtn" onClick={onSignOut}>
        Sign out
      </button>
    </span>
  )
}

export function Alert({ tone = 'warn', children }: { tone?: 'warn' | 'danger' | 'info'; children: ReactNode }) {
  return (
    <div className={`alert ${tone}`} role="alert">
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="alertIcon">
        <path d="M12 3 L22 20 H2 Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <path d="M12 10 V14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="12" cy="17" r="1.2" fill="currentColor" />
      </svg>
      <div className="alertBody">{children}</div>
    </div>
  )
}

export function Icon({ name, size = 16 }: { name: 'back' | 'prev' | 'next' | 'trash' | 'flag' | 'play' | 'chart' | 'puzzle' | 'check' | 'x' | 'bulb' | 'list' | 'fire' | 'book' | 'lock' | 'sound' | 'mute' | 'menu' | 'gear'; size?: number }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {name === 'back' && <path d="M15 18 L9 12 L15 6" {...p} />}
      {name === 'prev' && <path d="M15 18 L9 12 L15 6" {...p} />}
      {name === 'next' && <path d="M9 18 L15 12 L9 6" {...p} />}
      {name === 'trash' && <path d="M4 7 H20 M9 7 V4 H15 V7 M6 7 L7 20 H17 L18 7" {...p} />}
      {name === 'flag' && <path d="M5 21 V4 M5 4 H17 L15 8 L17 12 H5" {...p} />}
      {name === 'play' && <path d="M7 5 L19 12 L7 19 Z" {...p} />}
      {name === 'chart' && <path d="M4 20 V10 M10 20 V4 M16 20 V13 M22 20 H2" {...p} />}
      {name === 'puzzle' && (
        <path d="M5 8 H9 A2.5 2.5 0 1 1 14 8 H18 V12 A2.5 2.5 0 1 1 18 17 V20 H5 Z" {...p} />
      )}
      {name === 'check' && <path d="M5 12.5 L10 17.5 L19 7" {...p} />}
      {name === 'x' && <path d="M6 6 L18 18 M18 6 L6 18" {...p} />}
      {name === 'bulb' && <path d="M9 18 H15 M10 21 H14 M12 3 A6 6 0 0 0 8 13.5 C9 14.5 9 15.5 9 16 H15 C15 15.5 15 14.5 16 13.5 A6 6 0 0 0 12 3 Z" {...p} />}
      {name === 'book' && <path d="M4 5 A2 2 0 0 1 6 3 H20 V19 H6 A2 2 0 0 0 4 21 Z M4 21 A2 2 0 0 1 6 19 M8 7 H16" {...p} />}
      {name === 'sound' && <path d="M4 9 H8 L13 5 V19 L8 15 H4 Z M16.5 8.5 A5 5 0 0 1 16.5 15.5 M19 6 A8.5 8.5 0 0 1 19 18" {...p} />}
      {name === 'mute' && <path d="M4 9 H8 L13 5 V19 L8 15 H4 Z M17 9.5 L22 14.5 M22 9.5 L17 14.5" {...p} />}
      {name === 'menu' && <path d="M4 7 H20 M4 12 H20 M4 17 H20" {...p} />}
      {name === 'gear' && (
        <path d="M12 9 A3 3 0 1 0 12 15 A3 3 0 1 0 12 9 Z M12 2 V5 M12 19 V22 M2 12 H5 M19 12 H22 M4.9 4.9 L7 7 M17 17 L19.1 19.1 M4.9 19.1 L7 17 M17 7 L19.1 4.9" {...p} />
      )}
      {name === 'lock' && <path d="M6 11 H18 V21 H6 Z M8 11 V8 A4 4 0 0 1 16 8 V11" {...p} />}
      {name === 'list' && <path d="M8 6 H20 M8 12 H20 M8 18 H20 M4 6 H4.01 M4 12 H4.01 M4 18 H4.01" {...p} />}
      {name === 'fire' && <path d="M12 3 C13 7 17 8 17 13.5 A5 5 0 0 1 7 13.5 C7 11 8.5 9.5 9.5 9 C9.5 11 10.5 12 11.5 12 C11.5 8.5 11 5.5 12 3 Z" {...p} />}
    </svg>
  )
}

interface ConfirmOptions {
  title: string
  body?: string
  confirmText: string
  cancelText?: string
  danger?: boolean
}

/** An in-app replacement for window.confirm. Render `dialog` somewhere; call `ask` to open it. */
export function useConfirm(): [ReactNode, (o: ConfirmOptions) => Promise<boolean>] {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((v: boolean) => void) | null>(null)
  const ask = useCallback((o: ConfirmOptions) => {
    setOpts(o)
    return new Promise<boolean>((r) => (resolver.current = r))
  }, [])
  const close = useCallback((v: boolean) => {
    resolver.current?.(v)
    resolver.current = null
    setOpts(null)
  }, [])
  const dialog = opts ? <ConfirmDialog {...opts} onClose={close} /> : null
  return [dialog, ask]
}

function ConfirmDialog({ title, body, confirmText, cancelText, danger, onClose }: ConfirmOptions & { onClose: (v: boolean) => void }) {
  const ok = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    ok.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="modalBackdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose(false)}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
        <h2 id="modalTitle">{title}</h2>
        {body && <p>{body}</p>}
        <div className="modalActions">
          <button className="btn ghost" onClick={() => onClose(false)}>
            {cancelText ?? 'Cancel'}
          </button>
          <button ref={ok} className={`btn ${danger ? 'danger' : 'primary'}`} onClick={() => onClose(true)}>
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}
