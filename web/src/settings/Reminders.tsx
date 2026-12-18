// Daily goal and reminder settings.
import { useState } from 'react'
import { isNativeApp } from '../platform'
import { allowReminders, syncReminders } from './reminders'
import { setSettings, useSettings } from './store'

const GOALS = [1, 3, 5, 10]
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

export function Reminders() {
  const s = useSettings()
  const [note, setNote] = useState<string | null>(null)
  const native = isNativeApp()

  const toggle = async (on: boolean) => {
    setNote(null)
    if (!on) {
      setSettings({ reminderAt: null })
      syncReminders()
      return
    }
    if (!(await allowReminders())) {
      setNote("Your phone said no to notifications. You can allow them for Gammonly in the phone's settings.")
      return
    }
    setSettings({ reminderAt: s.reminderAt ?? 19 * 60 })
    syncReminders()
  }

  return (
    <section className="card setCard">
      <h2>Daily puzzles</h2>
      <div className="setRow">
        <span className="setText">
          <span>Daily goal</span>
          <small>Hit it each day to build your day streak.</small>
        </span>
        <div className="segmented" role="radiogroup" aria-label="Puzzles a day">
          {GOALS.map((g) => (
            <button
              key={g}
              role="radio"
              aria-checked={s.dailyGoal === g}
              className={s.dailyGoal === g ? 'on' : ''}
              onClick={() => {
                setSettings({ dailyGoal: g })
                syncReminders()
              }}
            >
              {g}
            </button>
          ))}
        </div>
      </div>
      {native ? (
        <>
          <label className="setRow">
            <span className="setText">
              <span>Remind me</span>
              <small>Only on days you haven't hit your goal yet.</small>
            </span>
            <input type="checkbox" className="toggleInput" checked={s.reminderAt !== null} onChange={(e) => toggle(e.target.checked)} />
          </label>
          {s.reminderAt !== null && (
            <label className="setRow">
              <span className="setText">
                <span>Time</span>
              </span>
              <input
                type="time"
                className="timeInput"
                value={hhmm(s.reminderAt)}
                onChange={(e) => {
                  const [h, m] = e.target.value.split(':').map(Number)
                  if (Number.isFinite(h) && Number.isFinite(m)) {
                    setSettings({ reminderAt: h * 60 + m })
                    syncReminders()
                  }
                }}
              />
            </label>
          )}
          {note && <small className="setNote">{note}</small>}
        </>
      ) : (
        <div className="setRow">
          <span className="setText">
            <span>Reminders</span>
            <small>A daily reminder is in the phone app. The website can't do daily reminders, but it can tell you when it's your move in a friend game (turn that on under Friends).</small>
          </span>
        </div>
      )}
    </section>
  )
}
