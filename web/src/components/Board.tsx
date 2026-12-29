import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react'
import { BAR, OFF, borneOff, type Position } from '../game/rules'
import type { Cube, Dice } from '../game/match'
import * as sound from '../sound'
import { buzz } from '../haptics'
import { speedFactor, useSettings, type BoardTheme } from '../settings/store'

// Geometry (SVG units). Human (player 0) moves from 24 down to 1, home bottom right.
const W = 60
const LEFT = 40
const RIGHT = 460
const BAR_X = 400
const TRAY_X = 840
const TOP = 20
const BOTTOM = 740
const R = 27

function pointX(n: number): number {
  if (n <= 6) return RIGHT + (6 - n) * W
  if (n <= 12) return LEFT + (12 - n) * W
  if (n <= 18) return LEFT + (n - 13) * W
  return RIGHT + (n - 19) * W
}
const isTop = (n: number) => n >= 13
const slotY = (n: number, k: number) => (isTop(n) ? TOP + R + k * 2 * R : BOTTOM - R - k * 2 * R)

interface Theme {
  wood: [string, string]
  felt: [string, string]
  light: [string, string]
  dark: [string, string]
  bar: string
  tray: string
  ck0: [string, string, string]
  ck0Edge: string
  ck1: [string, string, string]
  ck1Edge: string
}

export const THEMES: Record<BoardTheme, { name: string; t: Theme }> = {
  classic: {
    name: 'Classic',
    t: {
      wood: ['#4a3424', '#2b1d13'], felt: ['#24614a', '#153b2d'], light: ['#e6d6b4', '#cdb78f'], dark: ['#9c4532', '#7a3021'],
      bar: '#24180f', tray: '#1f150d', ck0: ['#fffefa', '#ece5d6', '#cfc5b1'], ck0Edge: '#b9b0a0', ck1: ['#525863', '#25292f', '#0d0f12'], ck1Edge: '#050607',
    },
  },
  navy: {
    name: 'Navy',
    t: {
      wood: ['#2a3346', '#161c28'], felt: ['#1f3b63', '#132641'], light: ['#dfe6ef', '#bfcad8'], dark: ['#c27a3a', '#9a5a24'],
      bar: '#121826', tray: '#0f1420', ck0: ['#ffffff', '#eef1f5', '#c9d0da'], ck0Edge: '#a9b3c0', ck1: ['#e0604f', '#b23a2c', '#7c2219'], ck1Edge: '#4d130d',
    },
  },
  walnut: {
    name: 'Walnut',
    t: {
      wood: ['#8a6440', '#5e4026'], felt: ['#d9c7a2', '#c2ad84'], light: ['#f3ead8', '#e4d6b8'], dark: ['#5c6b3a', '#44512a'],
      bar: '#4a321d', tray: '#3e2a18', ck0: ['#fffdf6', '#f1e9d6', '#d6cab0'], ck0Edge: '#a99b7f', ck1: ['#6b4a33', '#4a3020', '#2c1b10'], ck1Edge: '#1a0f08',
    },
  },
  slate: {
    name: 'Slate',
    t: {
      wood: ['#3a3f47', '#22262c'], felt: ['#5b6470', '#434a54'], light: ['#d9dde3', '#b9bfc8'], dark: ['#2f8f83', '#20695f'],
      bar: '#1c1f24', tray: '#181a1f', ck0: ['#fffaf0', '#f2e6cc', '#d8c69f'], ck0Edge: '#b29d70', ck1: ['#3b3f46', '#1f2227', '#0b0c0e'], ck1Edge: '#000000',
    },
  },
  contrast: {
    name: 'High contrast',
    t: {
      wood: ['#111111', '#000000'], felt: ['#0c3b2a', '#072619'], light: ['#ffffff', '#e8e8e8'], dark: ['#ffb000', '#d99400'],
      bar: '#000000', tray: '#000000', ck0: ['#ffffff', '#ffffff', '#dedede'], ck0Edge: '#000000', ck1: ['#e0005a', '#b8004a', '#80002f'], ck1Edge: '#ffffff',
    },
  },
}

/** The point (1-24, human numbering), the bar (25) or the tray (0) under board coordinates. */
export function pointAt(x: number, y: number): number | null {
  if (x >= BAR_X && x < BAR_X + 60) return BAR
  if (x >= TRAY_X) return OFF
  const top = y < 380
  if (x >= LEFT && x < LEFT + 360) {
    const col = Math.floor((x - LEFT) / W)
    return top ? 13 + col : 12 - col
  }
  if (x >= RIGHT && x < RIGHT + 360) {
    const col = Math.floor((x - RIGHT) / W)
    return top ? 19 + col : 6 - col
  }
  return null
}

/** A move to draw as arrows: steps in the mover's own numbering (25 = bar, 0 = off). */
export interface ShownMove {
  player: 0 | 1
  steps: { from: number; to: number }[]
}

interface Props {
  pos: Position
  dice: Dice | null
  usedFlags: boolean[] // one per die face shown
  diceOwner: 0 | 1 | null
  cube: Cube
  /** When set, the cube is tappable and offers a double. */
  onCube?: () => void
  sources: Set<number> // clickable source points (human view; 25 = bar)
  selected: number | null
  targets: Set<number> // clickable destinations (0 = off)
  onSource: (n: number) => void
  onTarget: (n: number) => void
  /** Extra wood on each side (SVG units), so the board can fill a wide landscape screen. */
  wide?: number
  /** Points to light up (lessons). */
  highlight?: number[]
  /** Tray labels for [you, opponent]. */
  names?: [string, string]
  /** Slide moved checkers into place and play sounds (live games only). */
  animate?: boolean
  /** Setting up a position: every point (1-24), the bar (25) and the tray (0) can be tapped. */
  onPointClick?: (n: number) => void
  /** Double-tap a checker: move it with one die straight away. */
  onQuick?: (n: number) => void
  /** The opponent's last move, drawn as arrows. */
  lastMove?: ShownMove | null
}

/**
 * Where a checker is drawn: point index i (0..23), 24 = bar, -1 = off. `below` counts
 * down from the top of the stack (0 = the top checker).
 */
function spot(pos: Position, player: 0 | 1, i: number, below = 0): [number, number] {
  if (i === 24) return [BAR_X + 30, player === 0 ? 460 : 300]
  if (i === -1) {
    const k = Math.max(0, borneOff(pos[player]) - 1 - below)
    return [TRAY_X + 52, player === 0 ? BOTTOM - 16 - k * 16 : TOP + 16 + k * 16]
  }
  const n = player === 0 ? i + 1 : 24 - i
  const slot = Math.max(0, Math.min(pos[player][i], 5) - 1 - below)
  return [pointX(n) + W / 2, slotY(n, slot)]
}

interface Slide {
  /** Key of the checker that arrives: `${point}-${slot}`, `bar0`, `bar1` or `off0`/`off1`. */
  key: string
  dx: number
  dy: number
  delay: number
}

/**
 * Work out which checkers moved between two positions, so they can slide from where
 * they were. Checkers leaving a spot are paired with checkers arriving elsewhere in
 * the order they travel (the furthest back goes furthest), which is right for a
 * normal move; it only matters for the look, not the game.
 */
export function slidesBetween(before: Position, after: Position, gap = 110): Slide[] {
  const out: Slide[] = []
  let n = 0
  for (const player of [0, 1] as const) {
    const from: number[] = []
    const to: number[] = []
    for (let i = 0; i < 25; i++) {
      const d = after[player][i] - before[player][i]
      for (let k = 0; k < -d; k++) from.push(i)
      for (let k = 0; k < d; k++) to.push(i)
    }
    const offDiff = borneOff(after[player]) - borneOff(before[player])
    for (let k = 0; k < offDiff; k++) to.push(-1)
    // a move shifts at most four checkers; anything bigger is a new position, not a move
    if (from.length === 0 || from.length !== to.length || from.length > 4) continue
    // the bar (24) is furthest back, off (-1) is furthest forward
    from.sort((a, b) => b - a)
    to.sort((a, b) => b - a)
    const left = new Map<number, number>()
    const arrived = new Map<number, number>()
    const arrivals = new Map<number, number>()
    for (const t of to) arrivals.set(t, (arrivals.get(t) ?? 0) + 1)
    for (let k = 0; k < from.length; k++) {
      const f = from[k]
      const t = to[k]
      const a = spot(before, player, f, left.get(f) ?? 0)
      left.set(f, (left.get(f) ?? 0) + 1)
      // the first to arrive ends up lowest in the stack
      const below = (arrivals.get(t) ?? 1) - 1 - (arrived.get(t) ?? 0)
      arrived.set(t, (arrived.get(t) ?? 0) + 1)
      const b = spot(after, player, t, below)
      const slot = Math.min(after[player][t] ?? 0, 5) - 1 - below
      if (t >= 0 && t < 24 && slot < 0) continue
      const key = t === 24 ? `bar${player}` : t === -1 ? `off${player}` : `${player === 0 ? t + 1 : 24 - t}-${slot}`
      out.push({ key, dx: a[0] - b[0], dy: a[1] - b[1], delay: n++ * gap })
    }
  }
  return out
}

export function Board(p: Props) {
  const { pos } = p
  const uid = useId().replace(/:/g, '')
  const ref = (name: string) => `url(#${name}${uid})`
  const settings = useSettings()
  const theme = THEMES[settings.theme]?.t ?? THEMES.classic.t
  const mirror = settings.leftHanded
  const pace = speedFactor(settings.speed)

  // Slides and sounds: compare with the position and dice shown last time.
  const prev = useRef<{ pos: Position; dice: string } | null>(null)
  const [slides, setSlides] = useState<{ seq: number; list: Slide[] }>({ seq: 0, list: [] })
  const [rolled, setRolled] = useState(0)
  const diceKey = p.dice ? `${p.diceOwner}:${p.dice.join('')}` : ''
  useLayoutEffect(() => {
    const last = prev.current
    prev.current = { pos, dice: diceKey }
    if (!p.animate || !last) return
    if (last.pos !== pos) {
      const list = slidesBetween(last.pos, pos, 110 * pace)
      if (list.length > 0) {
        setSlides((s) => ({ seq: s.seq + 1, list }))
        list.forEach((sl) => (sl.key.startsWith('bar') ? sound.hit(sl.delay / 1000 + 0.2) : sound.checker(sl.delay / 1000 + 0.2)))
        if (list.some((sl) => sl.key.startsWith('bar'))) buzz('hit')
      }
    }
    if (diceKey && diceKey !== last.dice) {
      setRolled((r) => r + 1)
      sound.dice()
      buzz('dice')
    }
    if (p.cube.value !== cubeValue.current) sound.cube()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, diceKey, p.animate])
  const cubeValue = useRef(p.cube.value)
  useLayoutEffect(() => {
    cubeValue.current = p.cube.value
  })
  const slideFor = (key: string) => slides.list.find((s) => s.key === key)

  // Dragging a checker: press on one you can move, slide it to a lit-up point.
  const svgRef = useRef<SVGSVGElement>(null)
  const layer = useRef<SVGGElement>(null)
  const [drag, setDrag] = useState<{ from: number; sx: number; sy: number; x: number; y: number; moved: boolean } | null>(null)
  const justDragged = useRef(false)
  const lastTap = useRef<{ n: number; t: number } | null>(null)
  const toBoard = (e: RPointerEvent) => {
    const svg = svgRef.current
    const g = layer.current
    const m = g?.getScreenCTM()
    if (!svg || !m) return null
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const q = pt.matrixTransform(m.inverse())
    return { x: q.x, y: q.y }
  }
  const onPointerDown = (e: RPointerEvent) => {
    if (p.sources.size === 0 || p.onPointClick) return
    const at = toBoard(e)
    if (!at) return
    const n = pointAt(at.x, at.y)
    if (n !== null && p.sources.has(n)) setDrag({ from: n, sx: at.x, sy: at.y, x: at.x, y: at.y, moved: false })
  }
  const onPointerMove = (e: RPointerEvent) => {
    if (!drag) return
    const at = toBoard(e)
    if (!at) return
    const moved = drag.moved || Math.hypot(at.x - drag.sx, at.y - drag.sy) > 14
    if (moved && !drag.moved && p.selected !== drag.from) p.onSource(drag.from)
    setDrag({ ...drag, x: at.x, y: at.y, moved })
  }
  const onPointerUp = (e: RPointerEvent) => {
    if (!drag) return
    if (drag.moved) {
      const at = toBoard(e)
      const n = at ? pointAt(at.x, at.y) : null
      if (n !== null && p.targets.has(n)) {
        p.onTarget(n)
        buzz('tap')
      }
      justDragged.current = true
      setTimeout(() => (justDragged.current = false), 350)
    }
    setDrag(null)
  }
  /** A tap on a point: a destination, or a checker to pick up (twice quickly: move it). */
  const tap = (n: number) => {
    if (justDragged.current) return
    if (p.targets.has(n)) {
      p.onTarget(n)
      lastTap.current = null
      return
    }
    const now = Date.now()
    if (p.onQuick && lastTap.current?.n === n && now - lastTap.current.t < 400) {
      lastTap.current = null
      p.onQuick(n)
      return
    }
    lastTap.current = { n, t: now }
    p.onSource(n)
  }
  const dragKeyPoint = (key: string) => (key === 'bar0' ? BAR : Number(key.split('-')[0]))
  const isTopOf = (key: string) => {
    if (key === 'bar0') return true
    const [n, k] = key.split('-').map(Number)
    return k === Math.min(pos[0][n - 1] ?? 0, 5) - 1
  }
  const stacks: { n: number; player: 0 | 1; count: number }[] = []
  for (let i = 0; i < 24; i++) {
    if (pos[0][i]) stacks.push({ n: i + 1, player: 0, count: pos[0][i] })
    if (pos[1][i]) stacks.push({ n: 24 - i, player: 1, count: pos[1][i] })
  }
  const humanOn = (n: number) => pos[0][n - 1] ?? 0
  const botOn = (n: number) => pos[1][24 - n] ?? 0

  const checker = (cx: number, cy: number, player: 0 | 1, key: string, label?: number, ring?: 'movable' | 'selected') => {
    const sl = p.animate ? slideFor(key) : undefined
    const style = sl ? ({ '--dx': `${sl.dx}px`, '--dy': `${sl.dy}px`, animationDelay: `${sl.delay}ms` } as CSSProperties) : undefined
    return (
    <g key={sl ? `${key}~${slides.seq}` : key} className={[sl ? 'slideIn' : '', drag?.moved && drag.from === dragKeyPoint(key) && isTopOf(key) ? 'dragging' : ''].join(' ').trim() || undefined} style={style}>
      <circle cx={cx} cy={cy + 2.5} r={R} fill="rgba(0,0,0,0.35)" />
      <circle cx={cx} cy={cy} r={R} fill={ref(`ck${player}`)} stroke={player === 0 ? theme.ck0Edge : theme.ck1Edge} strokeWidth={1.5} />
      <circle cx={cx} cy={cy} r={R - 8} fill="none" stroke={player === 0 ? 'rgba(120,105,85,0.35)' : 'rgba(255,255,255,0.12)'} strokeWidth={2} />
      {ring && <circle cx={cx} cy={cy} r={R + 2} className={`checkerRing ${ring}`} />}
      {label !== undefined && (
        <g className={`countBadge p${player}`}>
          <circle cx={cx} cy={cy} r={17} />
          <text x={cx} y={cy + 7} className="count" textAnchor="middle">
            {label}
          </text>
        </g>
      )}
    </g>
    )
  }

  const stackAt = (n: number, player: 0 | 1, count: number) => {
    const cx = pointX(n) + W / 2
    const shown = Math.min(count, 5)
    const out = []
    for (let k = 0; k < shown; k++) {
      const last = k === shown - 1
      const ring = last && player === 0 ? (p.selected === n ? 'selected' : p.sources.has(n) && p.selected === null ? 'movable' : undefined) : undefined
      out.push(checker(cx, slotY(n, k), player, `${n}-${k}`, last && count > 5 ? count : undefined, ring))
    }
    return out
  }

  const cubeY = p.cube.owner === -1 ? 380 : p.cube.owner === 0 ? BOTTOM - 40 : TOP + 40
  const offHuman = borneOff(pos[0])
  const offBot = borneOff(pos[1])

  return (
    <svg
      ref={svgRef}
      viewBox={`${-(p.wide ?? 0)} 0 ${960 + 2 * (p.wide ?? 0)} 760`}
      className={`board${mirror ? ' mirror' : ''}`}
      role="img"
      aria-label="Backgammon board"
      style={{ '--pace': pace, touchAction: p.sources.size > 0 && !p.onPointClick ? 'none' : undefined } as CSSProperties}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrag(null)}
    >
      <defs>
        <linearGradient id={`wood${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={theme.wood[0]} />
          <stop offset="1" stopColor={theme.wood[1]} />
        </linearGradient>
        <radialGradient id={`felt${uid}`} cx="0.5" cy="0.5" r="0.75">
          <stop offset="0" stopColor={theme.felt[0]} />
          <stop offset="1" stopColor={theme.felt[1]} />
        </radialGradient>
        <linearGradient id={`ptL${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={theme.light[0]} />
          <stop offset="1" stopColor={theme.light[1]} />
        </linearGradient>
        <linearGradient id={`ptD${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={theme.dark[0]} />
          <stop offset="1" stopColor={theme.dark[1]} />
        </linearGradient>
        <radialGradient id={`ck0${uid}`} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor={theme.ck0[0]} />
          <stop offset="0.65" stopColor={theme.ck0[1]} />
          <stop offset="1" stopColor={theme.ck0[2]} />
        </radialGradient>
        <radialGradient id={`ck1${uid}`} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor={theme.ck1[0]} />
          <stop offset="0.6" stopColor={theme.ck1[1]} />
          <stop offset="1" stopColor={theme.ck1[2]} />
        </radialGradient>
        <marker id={`arrow${uid}`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" className="moveArrowHead" />
        </marker>
      </defs>

      <g ref={layer} transform={mirror ? 'translate(970 0) scale(-1 1)' : undefined}>
      <rect x={20 - (p.wide ?? 0)} y={0} width={930 + 2 * (p.wide ?? 0)} height={760} rx={16} fill={ref('wood')} />
      <rect x={LEFT} y={TOP} width={360} height={720} rx={4} fill={ref('felt')} />
      <rect x={RIGHT} y={TOP} width={360} height={720} rx={4} fill={ref('felt')} />
      <rect x={BAR_X + 4} y={TOP} width={52} height={720} rx={6} fill={theme.bar} />
      <rect x={TRAY_X + 8} y={TOP} width={88} height={720} rx={6} fill={theme.tray} />
      <line x1={TRAY_X + 14} x2={TRAY_X + 90} y1={380} y2={380} stroke="rgba(240,225,200,0.12)" strokeWidth={2} />
      <text x={TRAY_X + 52} y={372} textAnchor="middle" className="trayLabel">{p.names?.[1] ?? 'Monty'}</text>
      <text x={TRAY_X + 52} y={398} textAnchor="middle" className="trayLabel">{p.names?.[0] ?? 'YOU'}</text>

      {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => {
        const x = pointX(n)
        const top = isTop(n)
        const d = top
          ? `M${x + 2},${TOP} L${x + W - 2},${TOP} L${x + W / 2},${TOP + 290} Z`
          : `M${x + 2},${BOTTOM} L${x + W - 2},${BOTTOM} L${x + W / 2},${BOTTOM - 290} Z`
        return (
          <g key={n}>
            <path d={d} className="point" fill={n % 2 ? ref('ptL') : ref('ptD')} />
            {p.targets.has(n) && <path d={d} className="targetGlow" />}
            {p.highlight?.includes(n) && <path d={d} className="lessonGlow" />}
            <text x={x + W / 2} y={top ? TOP - 5 : BOTTOM + 15} className="pointnum" textAnchor="middle">
              {n}
            </text>
          </g>
        )
      })}

      {stacks.flatMap((s) => stackAt(s.n, s.player, s.count))}

      {/* landing markers for the selected checker */}
      {[...p.targets].filter((n) => n >= 1 && n <= 24).map((n) => {
        const cy = slotY(n, botOn(n) ? 0 : Math.min(humanOn(n), 4))
        return <circle key={`t${n}`} cx={pointX(n) + W / 2} cy={cy} r={11} className="targetDot" />
      })}

      {/* click areas sit above the checkers */}
      {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => {
        const x = pointX(n)
        const top = isTop(n)
        const clickable = p.targets.has(n) || p.sources.has(n)
        if (!clickable) return null
        return (
          <g key={`hit${n}`} className="hoverable">
            <rect x={x} y={top ? TOP : BOTTOM - 340} width={W} height={340} className="hoverGlow" />
            <rect x={x} y={top ? TOP : BOTTOM - 360} width={W} height={360} className="hit" data-point={n} onClick={() => tap(n)} />
          </g>
        )
      })}

      {/* bar: bot top half, human bottom half */}
      {pos[1][24] > 0 && checker(BAR_X + 30, 300, 1, 'bar1', pos[1][24] > 1 ? pos[1][24] : undefined)}
      {pos[0][24] > 0 && (
        <g onClick={() => p.sources.has(BAR) && tap(BAR)} className={p.sources.has(BAR) ? 'clickable' : ''} data-point={BAR}>
          {checker(
            BAR_X + 30,
            460,
            0,
            'bar0',
            pos[0][24] > 1 ? pos[0][24] : undefined,
            p.selected === BAR ? 'selected' : p.sources.has(BAR) && p.selected === null ? 'movable' : undefined,
          )}
        </g>
      )}

      {p.sources.has(BAR) && (
        <rect x={BAR_X + 4} y={390} width={52} height={330} className="hit" data-point={BAR} onClick={() => tap(BAR)} />
      )}

      {/* borne off */}
      {Array.from({ length: offBot }, (_, k) => (
        <rect key={`ob${k}`} x={TRAY_X + 17} y={TOP + 10 + k * 16} width={70} height={12} rx={3} fill={ref('ck1')} stroke={theme.ck1Edge} />
      ))}
      {Array.from({ length: offHuman }, (_, k) => (
        <rect key={`oh${k}`} x={TRAY_X + 17} y={BOTTOM - 22 - k * 16} width={70} height={12} rx={3} fill={ref('ck0')} stroke={theme.ck0Edge} />
      ))}
      {/* how many are off, once there are a few */}
      {offBot >= 3 && (
        <text x={TRAY_X + 52} y={TOP + 10 + offBot * 16 + 18} className="offCount" textAnchor="middle">
          {offBot} off
        </text>
      )}
      {offHuman >= 3 && (
        <text x={TRAY_X + 52} y={BOTTOM - 22 - (offHuman - 1) * 16 - 10} className="offCount" textAnchor="middle">
          {offHuman} off
        </text>
      )}
      {/* a checker borne off slides to the tray before it lands */}
      {p.animate &&
        slides.list
          .filter((sl) => sl.key.startsWith('off'))
          .map((sl, k) => {
            const pl = sl.key === 'off0' ? 0 : 1
            const [x, y] = spot(pos, pl, -1)
            return (
              <g
                key={`offslide${slides.seq}-${k}`}
                className="slideIn fadeOut"
                style={{ '--dx': `${sl.dx}px`, '--dy': `${sl.dy}px`, animationDelay: `${sl.delay}ms` } as CSSProperties}
              >
                <circle cx={x} cy={y} r={R} fill={ref(`ck${pl}`)} stroke={pl === 0 ? theme.ck0Edge : theme.ck1Edge} strokeWidth={1.5} />
              </g>
            )
          })}
      {p.targets.has(OFF) && (
        <rect x={TRAY_X + 8} y={440} width={88} height={300} rx={6} className="target-tray" data-point={OFF} onClick={() => p.onTarget(OFF)} />
      )}

      {/* cube */}
      <g
        transform={`translate(${BAR_X + 30 - 22}, ${cubeY - 22})`}
        className={p.onCube ? 'cube offerable' : 'cube'}
        onClick={p.onCube}
        role={p.onCube ? 'button' : undefined}
        aria-label={p.onCube ? `Double to ${p.cube.value * 2}` : undefined}
      >
        <rect y={3} width={44} height={44} rx={8} fill="rgba(0,0,0,0.35)" />
        <rect width={44} height={44} rx={8} fill="#f7f3ea" stroke="#cfc5b1" strokeWidth={1.5} />
        <text x={22} y={29} textAnchor="middle" className="cubeval">
          {p.cube.value === 1 ? 64 : p.cube.value}
        </text>
      </g>

      {/* dice: shown on the right half for the human, left half for the bot */}
      {p.dice &&
        diceFaces(p.dice).map((v, k, all) => {
          const span = all.length * 70 - 14
          const x = (p.diceOwner === 0 ? RIGHT : LEFT) + (360 - span) / 2 + k * 70
          return <Die key={`${k}-${rolled}`} x={x} y={352} value={v} used={!!p.usedFlags[k]} owner={p.diceOwner ?? 0} roll={!!p.animate} />
        })}
      {/* setting up a position: tap anywhere */}
      {p.onPointClick && (
        <g className="editAreas">
          {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
            <rect key={`e${n}`} x={pointX(n)} y={isTop(n) ? TOP : BOTTOM - 360} width={W} height={360} className="hit editHit" data-point={n} onClick={() => p.onPointClick!(n)} />
          ))}
          <rect x={BAR_X + 4} y={TOP} width={52} height={720} className="hit editHit" data-point={25} onClick={() => p.onPointClick!(25)} />
          <rect x={TRAY_X + 8} y={TOP} width={88} height={720} className="hit editHit" data-point={0} onClick={() => p.onPointClick!(0)} />
        </g>
      )}

      {/* the opponent's last move */}
      {p.lastMove &&
        p.lastMove.steps.map((st, k) => {
          const a = arrowEnd(pos, p.lastMove!.player, st.from, true)
          const b = arrowEnd(pos, p.lastMove!.player, st.to, false)
          if (!a || !b) return null
          const mx = (a[0] + b[0]) / 2
          const my = (a[1] + b[1]) / 2 + (a[1] < 380 ? 60 : -60)
          return <path key={`arrow${k}`} d={`M${a[0]},${a[1]} Q${mx},${my} ${b[0]},${b[1]}`} className="moveArrow" markerEnd={ref('arrow')} />
        })}

      {/* a checker being dragged */}
      {drag?.moved && (
        <g className="dragGhost">
          <circle cx={drag.x} cy={drag.y + 4} r={R + 3} fill="rgba(0,0,0,0.35)" />
          <circle cx={drag.x} cy={drag.y} r={R + 3} fill={ref('ck0')} stroke={theme.ck0Edge} strokeWidth={1.5} />
        </g>
      )}
      </g>
    </svg>
  )
}

/** Where an arrow for one step starts or ends: `n` in the mover's own numbering. */
function arrowEnd(pos: Position, player: 0 | 1, n: number, start: boolean): [number, number] | null {
  if (n === BAR) return [BAR_X + 30, player === 0 ? 460 : 300]
  if (n === OFF) return [TRAY_X + 52, player === 0 ? BOTTOM - 60 : TOP + 60]
  if (n < 1 || n > 24) return null
  const h = player === 0 ? n : 25 - n // human numbering, for drawing
  const count = pos[player][n - 1] ?? 0
  // start: the gap the checker left; end: the checker now on top
  const slot = start ? Math.min(count, 4) : Math.max(0, Math.min(count, 5) - 1)
  return [pointX(h) + W / 2, slotY(h, slot)]
}

export function diceFaces(d: Dice): number[] {
  return d[0] === d[1] ? [d[0], d[0], d[0], d[0]] : [d[0], d[1]]
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.27, 0.25], [0.73, 0.25], [0.27, 0.5], [0.73, 0.5], [0.27, 0.75], [0.73, 0.75]],
}

function Die({ x, y, value, used, owner, roll }: { x: number; y: number; value: number; used: boolean; owner: 0 | 1; roll?: boolean }) {
  const s = 56
  return (
    <g transform={`translate(${x}, ${y})`} className={`die${used ? ' used' : ''}`}>
      <g className={roll ? 'dieRoll' : undefined}>
      <rect y={4} width={s} height={s} rx={11} fill="rgba(0,0,0,0.4)" />
      <rect width={s} height={s} rx={11} fill={owner === 0 ? '#faf7f0' : '#1c1f24'} stroke={owner === 0 ? '#cfc5b1' : '#3a3f48'} strokeWidth={1.5} />
      {PIPS[value].map(([px, py], i) => (
        <circle key={i} cx={px * s} cy={py * s} r={5.2} fill={owner === 0 ? '#1d1d1f' : '#f2ede2'} />
      ))}
      </g>
    </g>
  )
}
