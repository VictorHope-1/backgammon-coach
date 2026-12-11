import { BAR, OFF, borneOff, type Position } from '../game/rules'
import type { Cube, Dice } from '../game/match'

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

interface Props {
  pos: Position
  dice: Dice | null
  usedFlags: boolean[] // one per die face shown
  diceOwner: 0 | 1 | null
  cube: Cube
  sources: Set<number> // clickable source points (human view; 25 = bar)
  selected: number | null
  targets: Set<number> // clickable destinations (0 = off)
  onSource: (n: number) => void
  onTarget: (n: number) => void
}

export function Board(p: Props) {
  const { pos } = p
  const stacks: { n: number; player: 0 | 1; count: number }[] = []
  for (let i = 0; i < 24; i++) {
    if (pos[0][i]) stacks.push({ n: i + 1, player: 0, count: pos[0][i] })
    if (pos[1][i]) stacks.push({ n: 24 - i, player: 1, count: pos[1][i] })
  }

  const checker = (cx: number, cy: number, player: 0 | 1, key: string, label?: number, highlight = false) => (
    <g key={key}>
      <circle cx={cx} cy={cy} r={R} className={`checker p${player}${highlight ? ' selected' : ''}`} />
      {label !== undefined && (
        <text x={cx} y={cy + 7} className={`count p${player}`} textAnchor="middle">
          {label}
        </text>
      )}
    </g>
  )

  const stackAt = (n: number, player: 0 | 1, count: number) => {
    const cx = pointX(n) + W / 2
    const shown = Math.min(count, 5)
    const out = []
    for (let k = 0; k < shown; k++) {
      const cy = isTop(n) ? TOP + R + k * 2 * R : BOTTOM - R - k * 2 * R
      const last = k === shown - 1
      out.push(checker(cx, cy, player, `${n}-${k}`, last && count > 5 ? count : undefined, last && p.selected === n && player === 0))
    }
    return out
  }

  const cubeY = p.cube.owner === -1 ? 380 : p.cube.owner === 0 ? BOTTOM - 40 : TOP + 40
  const offHuman = borneOff(pos[0])
  const offBot = borneOff(pos[1])

  return (
    <svg viewBox="0 0 960 760" className="board" role="img" aria-label="Backgammon board">
      <rect x={20} y={0} width={930} height={760} className="frame" />
      <rect x={LEFT} y={TOP} width={360} height={720} className="felt" />
      <rect x={RIGHT} y={TOP} width={360} height={720} className="felt" />
      <rect x={BAR_X} y={TOP} width={60} height={720} className="bar" />
      <rect x={TRAY_X} y={TOP} width={100} height={720} className="tray" />

      {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => {
        const x = pointX(n)
        const top = isTop(n)
        const d = top
          ? `M${x},${TOP} L${x + W},${TOP} L${x + W / 2},${TOP + 300} Z`
          : `M${x},${BOTTOM} L${x + W},${BOTTOM} L${x + W / 2},${BOTTOM - 300} Z`
        return (
          <g key={n}>
            <path
              d={d}
              className={`point ${n % 2 ? 'odd' : 'even'}${p.targets.has(n) ? ' target' : ''}`}
            />
            <text x={x + W / 2} y={top ? TOP - 4 : BOTTOM + 16} className="pointnum" textAnchor="middle">
              {n}
            </text>
          </g>
        )
      })}

      {stacks.flatMap((s) => stackAt(s.n, s.player, s.count))}

      {/* click areas sit above the checkers */}
      {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => {
        const x = pointX(n)
        const top = isTop(n)
        const clickable = p.targets.has(n) || p.sources.has(n)
        return (
          <g key={`hit${n}`} className={p.targets.has(n) ? 'tgt' : p.sources.has(n) ? 'src' : ''}>
            {clickable && (
              <rect
                x={x}
                y={top ? TOP : BOTTOM - 340}
                width={W}
                height={340}
                className="hit"
                onClick={() => (p.targets.has(n) ? p.onTarget(n) : p.onSource(n))}
              />
            )}
          </g>
        )
      })}

      {/* bar: bot top half, human bottom half */}
      {pos[1][24] > 0 && checker(BAR_X + 30, 300, 1, 'bar1', pos[1][24] > 1 ? pos[1][24] : undefined)}
      {pos[0][24] > 0 && (
        <g onClick={() => p.sources.has(BAR) && p.onSource(BAR)} className={p.sources.has(BAR) ? 'clickable' : ''}>
          {checker(BAR_X + 30, 460, 0, 'bar0', pos[0][24] > 1 ? pos[0][24] : undefined, p.selected === BAR)}
        </g>
      )}

      {/* borne off */}
      {Array.from({ length: offBot }, (_, k) => (
        <rect key={`ob${k}`} x={TRAY_X + 15} y={TOP + 10 + k * 16} width={70} height={12} className="off p1" />
      ))}
      {Array.from({ length: offHuman }, (_, k) => (
        <rect key={`oh${k}`} x={TRAY_X + 15} y={BOTTOM - 22 - k * 16} width={70} height={12} className="off p0" />
      ))}
      {p.targets.has(OFF) && (
        <rect x={TRAY_X} y={440} width={100} height={300} className="hit target-tray" onClick={() => p.onTarget(OFF)} />
      )}

      {/* cube */}
      <g transform={`translate(${BAR_X + 30 - 22}, ${cubeY - 22})`}>
        <rect width={44} height={44} rx={6} className="cube" />
        <text x={22} y={30} textAnchor="middle" className="cubeval">
          {p.cube.value === 1 ? 64 : p.cube.value}
        </text>
      </g>

      {/* dice: shown on the right half for the human, left half for the bot */}
      {p.dice &&
        diceFaces(p.dice).map((v, k) => {
          const x = (p.diceOwner === 0 ? RIGHT + 120 : LEFT + 120) + k * 70
          return <Die key={k} x={x} y={350} value={v} used={!!p.usedFlags[k]} owner={p.diceOwner ?? 0} />
        })}
    </svg>
  )
}

export function diceFaces(d: Dice): number[] {
  return d[0] === d[1] ? [d[0], d[0], d[0], d[0]] : [d[0], d[1]]
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.25, 0.25], [0.75, 0.75]],
  3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]],
  4: [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]],
  5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]],
  6: [[0.25, 0.25], [0.75, 0.25], [0.25, 0.5], [0.75, 0.5], [0.25, 0.75], [0.75, 0.75]],
}

function Die({ x, y, value, used, owner }: { x: number; y: number; value: number; used: boolean; owner: 0 | 1 }) {
  const s = 56
  return (
    <g transform={`translate(${x}, ${y})`} className={`die p${owner}${used ? ' used' : ''}`}>
      <rect width={s} height={s} rx={9} />
      {PIPS[value].map(([px, py], i) => (
        <circle key={i} cx={px * s} cy={py * s} r={5.5} />
      ))}
    </g>
  )
}
