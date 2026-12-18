// Today's puzzle goal and the day streak, on the Puzzles page and the Play page.
import { Icon } from '../components/ui'
import { useSettings } from '../settings/store'
import { dayStreak, doneToday, useProgress } from './progress'

export function DailyGoal() {
  const progress = useProgress()
  const { dailyGoal } = useSettings()
  const done = doneToday(progress)
  const streak = dayStreak(progress, dailyGoal)
  const hit = done >= dailyGoal
  return (
    <div className={`dailyGoal${hit ? ' hit' : ''}`}>
      <div className="goalRing" style={{ '--p': Math.min(1, done / dailyGoal) } as React.CSSProperties} aria-hidden="true">
        {hit ? <Icon name="check" size={18} /> : <span>{done}</span>}
      </div>
      <div className="goalText">
        <strong>{hit ? "Today's goal done" : `${done} of ${dailyGoal} puzzles today`}</strong>
        <small className="muted">
          {streak > 0 ? (
            <>
              <Icon name="fire" size={12} /> {streak} {streak === 1 ? 'day' : 'days'} in a row
            </>
          ) : (
            'Hit your goal today to start a streak'
          )}{' '}
          · <a href="#/settings">change</a>
        </small>
      </div>
    </div>
  )
}
