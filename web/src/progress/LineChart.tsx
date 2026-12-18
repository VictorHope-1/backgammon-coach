// A small line chart in SVG with a hover read-out: one series, thin line, dots for
// each point, a faint grid. Used on the Progress page.
import { useId, useState } from 'react'

export interface ChartPoint {
  y: number
  /** Shown when you hover the point. */
  label: string
}

interface Props {
  points: ChartPoint[]
  /** Smoothed line drawn over the points (e.g. a running average), same length. */
  trend?: number[]
  yMin?: number
  yMax?: number
  /** Gridline values. */
  ticks: number[]
  format: (y: number) => string
  height?: number
  ariaLabel: string
}

const W = 640
const PAD_L = 36
const PAD_R = 10
const PAD_T = 10
const PAD_B = 10

export function LineChart({ points, trend, yMin, yMax, ticks, format, height = 180, ariaLabel }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const id = useId()
  const n = points.length
  if (n === 0) return null
  const lo = yMin ?? Math.min(...points.map((p) => p.y), ...ticks)
  const hi = yMax ?? Math.max(...points.map((p) => p.y), ...ticks)
  const H = height
  const x = (i: number) => (n === 1 ? (PAD_L + W - PAD_R) / 2 : PAD_L + (i * (W - PAD_L - PAD_R)) / (n - 1))
  const y = (v: number) => PAD_T + (1 - (v - lo) / (hi - lo || 1)) * (H - PAD_T - PAD_B)
  const path = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const pick = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect()
    const fx = ((clientX - r.left) / r.width) * W
    return Math.max(0, Math.min(n - 1, Math.round(((fx - PAD_L) / (W - PAD_L - PAD_R)) * (n - 1))))
  }
  const h = hover ?? n - 1
  return (
    <div className="lineChart">
      <div className="lcReadout">
        <strong className="tabular">{format(points[h].y)}</strong> <span className="muted">{points[h].label}</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={ariaLabel}
        aria-describedby={id}
        onMouseMove={(e) => setHover(pick(e.clientX, e.currentTarget))}
        onMouseLeave={() => setHover(null)}
        onTouchMove={(e) => setHover(pick(e.touches[0].clientX, e.currentTarget))}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD_L} x2={W - PAD_R} y1={y(t)} y2={y(t)} className="lcGrid" />
            <text x={PAD_L - 6} y={y(t) + 4} textAnchor="end" className="lcTick">
              {format(t)}
            </text>
          </g>
        ))}
        {hover !== null && <line x1={x(h)} x2={x(h)} y1={PAD_T} y2={H - PAD_B} className="lcCursor" />}
        {n > 1 && <path d={path(points.map((p) => p.y))} className={trend ? 'lcRaw' : 'lcLine'} />}
        {trend && n > 1 && <path d={path(trend)} className="lcLine" />}
        {n <= 60 && points.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.y)} r={i === h ? 5 : 3} className={i === h ? 'lcDot on' : 'lcDot'} />)}
        {n > 60 && <circle cx={x(h)} cy={y(points[h].y)} r={5} className="lcDot on" />}
      </svg>
      <p id={id} className="srOnly">
        {points.map((p) => `${p.label}: ${format(p.y)}`).join('; ')}
      </p>
    </div>
  )
}

/** Running average over the last `k` values. */
export function runningAverage(vals: number[], k = 5): number[] {
  return vals.map((_, i) => {
    const part = vals.slice(Math.max(0, i - k + 1), i + 1)
    return part.reduce((a, b) => a + b, 0) / part.length
  })
}
