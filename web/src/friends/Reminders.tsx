// "Turn reminders" switch for friend games.
import { isNativeApp } from '../platform'
import { useReminders } from '../push'

export function Reminders({ compact }: { compact?: boolean }) {
  const [state, toggle, error] = useReminders()
  if (state === 'unsupported')
    return compact ? null : (
      <p className="muted reminderNote">
        {isNativeApp()
          ? "Turn reminders aren't in the phone app yet. You can turn them on in the website instead."
          : "This browser can't show notifications, so you won't get turn reminders here."}
      </p>
    )
  if (state === 'install')
    return <p className="muted reminderNote">To get a reminder when it's your move, add Gammonly to your Home Screen (Share, then Add to Home Screen) and turn reminders on from there.</p>
  if (state === 'blocked')
    return <p className="muted reminderNote">Notifications are blocked for Gammonly. Allow them in your browser's site settings to get turn reminders.</p>
  return (
    <div className="reminderRow">
      <span>
        <strong>Turn reminders</strong>
        <small className="muted">{state === 'on' ? "We'll tell you when it's your move." : 'Get a notification when it’s your move.'}</small>
      </span>
      <button className={`switch${state === 'on' ? ' on' : ''}`} role="switch" aria-checked={state === 'on'} aria-label="Turn reminders" disabled={state === 'busy'} onClick={toggle}>
        <span />
      </button>
      {error && <small className="reminderError">{error}</small>}
    </div>
  )
}
