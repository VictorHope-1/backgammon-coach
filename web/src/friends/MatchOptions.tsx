// Match length, clock and rated/unrated: the choices for a game against a person.
import { CLOCKS, type ClockControl } from '../game/online'
import type { MatchOptions } from './api'

const LENGTHS = [1, 3, 5, 7]
const CLOCK_ORDER: ClockControl[] = ['none', 'blitz', 'standard', 'daily']

export function clockName(c: ClockControl): string {
  return c === 'none' ? 'No clock' : CLOCKS[c].name
}

export function describeOptions(o: { length: number; clock: ClockControl; rated: boolean }): string {
  return `${o.length}-point${o.clock !== 'none' ? ` ${clockName(o.clock).toLowerCase()}` : ''} ${o.rated ? 'rated ' : ''}match`
}

export function MatchOptionsPicker({ value, onChange, showRated = true }: { value: MatchOptions; onChange: (o: MatchOptions) => void; showRated?: boolean }) {
  return (
    <div className="matchOptions">
      <div className="friendLengths" role="radiogroup" aria-label="Match length">
        {LENGTHS.map((n) => (
          <button key={n} role="radio" aria-checked={value.length === n} className={value.length === n ? 'selected' : ''} onClick={() => onChange({ ...value, length: n })}>
            {n} pt
          </button>
        ))}
      </div>
      <div className="friendLengths clocks" role="radiogroup" aria-label="Clock">
        {CLOCK_ORDER.map((c) => (
          <button
            key={c}
            role="radio"
            aria-checked={value.clock === c}
            className={value.clock === c ? 'selected' : ''}
            onClick={() => onChange({ ...value, clock: c })}
            title={c === 'none' ? 'Take as long as you like' : CLOCKS[c].hint}
          >
            {clockName(c)}
          </button>
        ))}
      </div>
      {value.clock !== 'none' && <div className="muted optionHint">{CLOCKS[value.clock].hint}. Run out of time and you lose the match.</div>}
      {showRated && (
        <label className="ratedToggle">
          <input type="checkbox" checked={value.rated} onChange={(e) => onChange({ ...value, rated: e.target.checked })} /> Rated: the result changes both your ratings
        </label>
      )}
    </div>
  )
}
