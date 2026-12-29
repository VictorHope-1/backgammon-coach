// Slim bar shown over a game on phones. The normal app bar and bottom tabs are hidden
// while a game is on screen so the board can be as big as possible.
import { useEffect, useState } from 'react'
import { setSound, useSound } from '../sound'
import { Icon } from './ui'

/** While active, the body gets the `gameMode` class (phone CSS hides the app bar and tabs). */
export function useGameMode(active: boolean) {
  useEffect(() => {
    if (!active) return
    document.body.classList.add('gameMode')
    return () => document.body.classList.remove('gameMode')
  }, [active])
}

export function GameTopBar({ title, onAbandon }: { title: string; onAbandon?: () => void }) {
  const [open, setOpen] = useState(false)
  const sound = useSound()
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  const close = () => setOpen(false)
  return (
    <div className="gameTopBar">
      <a className="btn ghost sm icon" href="#/" aria-label="Back to Play" title="Back to Play">
        <Icon name="back" size={18} />
      </a>
      <span className="gameTopTitle">{title}</span>
      <button className="btn ghost sm icon" onClick={() => setSound(!sound)} aria-pressed={sound} aria-label={sound ? 'Turn sound off' : 'Turn sound on'}>
        <Icon name={sound ? 'sound' : 'mute'} size={18} />
      </button>
      <button className="btn ghost sm icon" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label="Menu">
        <Icon name="menu" size={18} />
      </button>
      {open && (
        <>
          <div className="gameMenuScrim" onClick={close} />
          <nav className="gameMenu card" aria-label="Game menu" onClick={close}>
            <a href="#/">Play</a>
            <a href="#/puzzles">Puzzles</a>
            <a href="#/learn">Learn</a>
            <a href="#/progress">Progress</a>
            <a href="#/friends">Friends</a>
            <a href="#/settings">
              <Icon name="gear" /> Settings
            </a>
            {onAbandon && (
              <button className="danger" onClick={onAbandon}>
                <Icon name="flag" /> Abandon match
              </button>
            )}
          </nav>
        </>
      )}
    </div>
  )
}
