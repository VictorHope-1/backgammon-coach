// Shared UI building blocks: app bar, engine status, icons, confirm dialog.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

/** Signed-in player on the hosted app (null when running locally), shown in the app bar. */
export const AccountContext = createContext<{ user: string | null; onSignOut: () => void }>({ user: null, onSignOut: () => {} })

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
  const state = ok === null ? 'checking' : ok ? 'online' : 'offline'
  const text = ok === null ? 'Connecting to engine' : ok ? 'Engine online' : 'Engine offline'
  return (
    <span className={`engineStatus ${state}`} title={text} aria-label={text}>
      <span className="dot" />
      <span className="engineText">{text}</span>
    </span>
  )
}

export function AppBar({ engineOk, crumbs, actions }: { engineOk: boolean | null; crumbs?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="appbar">
      <div className="appbarLeft">
        <Logo />
        <span className="brand">Backgammon Coach</span>
        {crumbs && <span className="crumbs">{crumbs}</span>}
      </div>
      <div className="appbarRight">
        {actions}
        <EngineStatus ok={engineOk} />
        <UserMenu />
      </div>
    </header>
  )
}

function UserMenu() {
  const { user, onSignOut } = useContext(AccountContext)
  if (!user) return null
  return (
    <span className="userMenu">
      <span className="userAvatar" aria-hidden="true">
        {user.slice(0, 1).toUpperCase()}
      </span>
      <span className="userName">{user}</span>
      <button className="btn sm ghost" onClick={onSignOut}>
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

export function Icon({ name, size = 16 }: { name: 'back' | 'prev' | 'next' | 'trash' | 'flag' | 'play' | 'chart'; size?: number }) {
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
    </svg>
  )
}

interface ConfirmOptions {
  title: string
  body?: string
  confirmText: string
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

function ConfirmDialog({ title, body, confirmText, danger, onClose }: ConfirmOptions & { onClose: (v: boolean) => void }) {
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
            Cancel
          </button>
          <button ref={ok} className={`btn ${danger ? 'danger' : 'primary'}`} onClick={() => onClose(true)}>
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}
