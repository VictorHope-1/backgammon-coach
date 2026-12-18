// Your winning chances through a game, like chess.com's evaluation graph. One point
// per decision, from Monty's numbers in the review; your errors are marked in their
// label colour. Hover (or tap) to see the decision, click to jump to it.
import { useState } from 'react'
import type { GameState } from '../game/match'
import type { GameReview, ReviewedDecision } from '../game/review'
import { other } from '../game/rules'

/** Player 0's chance of winning the game after each decision (0..1), or null where unknown. */
export function winSeries(review: GameReview, game?: GameState): (number | null)[] {
  const out: (number | null)[] = []
  let last: number | null = 0.5
  for (const d of review.decisions) {
    const v = winAfter(d)
    if (v !== null) last = v
    out.push(v ?? last)
  }
  // the last decision before the game ended: show the result
  if (game?.result && out.length > 0) out[out.length - 1] = game.result.winner === 0 ? 1 : 0
  return out
}

function winAfter(d: ReviewedDecision): number | null {
  if (d.kind === 'move') {
    const p = d.playedProbs ?? (d.label === 'forced' ? d.alternatives[0]?.probs : null)
    if (!p) return null
    return d.player === 0 ? p[0] : 1 - p[0]
  }
  if (!d.cubeProbs?.length) return null
  const doubler = d.kind === 'cube' ? d.player : other(d.player)
  const w = d.cubeProbs[0]
  return doubler === 0 ? w : 1 - w
}

const W = 600
const H = 120
const PAD = 6
const BAD = new Set(['inaccuracy', 'mistake', 'blunder'])

interface Props {
  review: GameReview
  game?: GameState
  current: number
  onPick: (n: number) => void
  /** Who "you" are in the tooltip, e.g. "You". */
  names: [string, string]
}

export function WinGraph({ review, game, current, onPick, names }: Props) {
  const series = winSeries(review, game)
  const [hover, setHover] = useState<number | null>(null)
  const n = series.length
  if (n < 2) return null
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / (n - 1)
  const y = (v: number) => PAD + (1 - v) * (H - 2 * PAD)
  const pts = series.map((v, i) => [x(i), y(v ?? 0.5)] as const)
  const line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ')
  const mid = y(0.5)
  const area = `M${pts[0][0]},${mid} ${pts.map(([px, py]) => `L${px.toFixed(1)},${py.toFixed(1)}`).join(' ')} L${pts[n - 1][0]},${mid} Z`
  const shown = hover ?? current
  const d = review.decisions[shown]
  const v = series[shown]

  const pick = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect()
    const fx = ((clientX - r.left) / r.width) * W
    return Math.max(0, Math.min(n - 1, Math.round(((fx - PAD) / (W - 2 * PAD)) * (n - 1))))
  }

  return (
    <div className="winGraph">
      <div className="winGraphHead">
        <span className="eyebrow">Your winning chances</span>
        {d && v !== null && (
          <span className="winGraphNow">
            <strong className="tabular">{Math.round(v * 100)}%</strong>
            <span className="muted">
              {' '}
              after {shown + 1}. {names[d.player]} {d.kind === 'move' ? d.played : d.played.toLowerCase()}
            </span>
          </span>
        )}
      </div>
      <div className="wgPlot">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label="Graph of your winning chances through the game"
        onMouseMove={(e) => setHover(pick(e.clientX, e.currentTarget))}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => onPick(pick(e.clientX, e.currentTarget))}
      >
        <clipPath id="wgAbove">
          <rect x={0} y={0} width={W} height={mid} />
        </clipPath>
        <clipPath id="wgBelow">
          <rect x={0} y={mid} width={W} height={H - mid} />
        </clipPath>
        <path d={area} className="wgAreaUp" clipPath="url(#wgAbove)" />
        <path d={area} className="wgAreaDown" clipPath="url(#wgBelow)" />
        <line x1={0} x2={W} y1={mid} y2={mid} className="wgMid" />
        <line x1={x(shown)} x2={x(shown)} y1={0} y2={H} className="wgCursor" />
        <path d={line} className="wgLine" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* markers are HTML so they stay round when the graph stretches */}
      <div className="wgMarks" aria-hidden="true">
        {review.decisions.map((dd, i) =>
          dd.player === 0 && BAD.has(dd.label) ? (
            <span
              key={i}
              className={`wgMark ${dd.label}`}
              style={{ left: `${(100 * x(i)) / W}%`, top: `${(100 * pts[i][1]) / H}%` }}
              title={`${i + 1}. ${dd.label}`}
            />
          ) : null,
        )}
        <span className="wgMark now" style={{ left: `${(100 * x(shown)) / W}%`, top: `${(100 * pts[shown][1]) / H}%` }} />
      </div>
      </div>
    </div>
  )
}
