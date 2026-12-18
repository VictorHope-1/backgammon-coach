// The match screen on a phone held sideways: the board fills the whole screen, and
// the scores, pips, match details and buttons sit on the board's wooden sides.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { MatchState } from '../game/match'
import { levelInfo } from '../levels'
import { Icon } from './ui'
import { setSound, useSound } from '../sound'

const QUERY = '(orientation: landscape) and (max-height: 560px)'

/** True on a phone (or any short screen) held in landscape. */
export function useLandscapePhone(): boolean {
  const [on, setOn] = useState(() => window.matchMedia(QUERY).matches)
  useEffect(() => {
    const mq = window.matchMedia(QUERY)
    const change = () => setOn(mq.matches)
    mq.addEventListener('change', change)
    return () => mq.removeEventListener('change', change)
  }, [])
  return on
}

/** Board height is 760 units; this many units of wood go on each side, at least. */
const MIN_SIDE = 230

interface Props {
  board: (wide: number) => ReactNode
  match: MatchState
  pips: [number, number]
  live: boolean
  thinking: boolean
  status: string
  moveText: string
  actions: ReactNode
  alerts: ReactNode
  onAbandon?: () => void
  dialog: ReactNode
  /** Opponent's name and what to show under the match length, for games against a friend. */
  opponent?: string
  detail?: string
}

export function LandscapeGame(p: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 844, h: 390 })
  const [menu, setMenu] = useState(false)
  const soundOn = useSound()

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Make the board exactly as wide as the screen: extra width becomes wood on both sides.
  const total = Math.max(960 + 2 * MIN_SIDE, (size.w / Math.max(size.h, 1)) * 760)
  const wide = (total - 960) / 2
  const stageW = Math.min(size.w, (size.h * total) / 760)
  const sidePct = `${(100 * (wide - 6)) / total}%`
  const g = p.match.game
  const turn = (pl: 0 | 1) => p.live && g.turn === pl

  const player = (pl: 0 | 1) => (
    <div className={`immPlayer${turn(pl) ? ' active' : ''}`}>
      <span className={`avatar p${pl}`} />
      <span className="immName">
        {pl === 0 ? 'You' : (p.opponent ?? 'Monty')}
        {pl === 1 && turn(1) && p.thinking && (
          <span className="thinking" aria-label="thinking">
            <i />
            <i />
            <i />
          </span>
        )}
        <small>{p.pips[pl]} pips</small>
      </span>
      <span className="immScore">{p.match.score[pl]}</span>
    </div>
  )

  return (
    <div className="immersive" ref={ref}>
      <div className="immStage" style={{ width: stageW, height: (stageW * 760) / total }}>
        {p.board(wide)}

        <div className="immSide left" style={{ width: sidePct }}>
          {player(1)}
          <div className="immMatch">
            <button className="immMenuBtn" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label="Menu">
              <span />
              <span />
              <span />
            </button>
            <div>
              <strong>{p.match.practice ? 'Practice game' : `${p.match.length}-point match`}</strong>
              <small>
                {!p.match.practice && (p.detail ?? `Game ${g.number} · ${levelInfo(p.match.level).name} bot`)}
                {g.crawford && ' · Crawford'}
                {g.cube.value > 1 && ` · cube ${g.cube.value}`}
              </small>
            </div>
          </div>
          {player(0)}
          {menu && (
            <div className="immMenu" role="menu">
              <a href="#/puzzles" role="menuitem">
                <Icon name="puzzle" /> Puzzles
              </a>
              <a href="#/learn" role="menuitem">
                <Icon name="book" /> Learn
              </a>
              <button role="menuitem" onClick={() => setSound(!soundOn)}>
                <Icon name={soundOn ? 'sound' : 'mute'} /> {soundOn ? 'Sound on' : 'Sound off'}
              </button>
              {p.onAbandon && (
                <button
                  role="menuitem"
                  onClick={() => {
                    setMenu(false)
                    p.onAbandon?.()
                  }}
                >
                  <Icon name="flag" /> Abandon match
                </button>
              )}
              <span className="muted">Turn your phone upright to see the menus.</span>
            </div>
          )}
        </div>

        <div className="immSide right" style={{ width: sidePct }}>
          {p.alerts}
          <div className="immStatus">{p.status}</div>
          {p.moveText && <div className="moveText">{p.moveText}</div>}
          <div className="immActions">{p.actions}</div>
        </div>
      </div>
      {p.dialog}
    </div>
  )
}
