// Settings page (#/settings): how the board looks and how games feel. Kept on this device.
import { THEMES } from '../components/Board'
import { AppBar } from '../components/ui'
import { isNativeApp } from '../platform'
import { setSound, useSound } from '../sound'
import { setSettings, useSettings, type Appearance, type BoardTheme, type GameSpeed } from './store'
import { Reminders } from './Reminders'
import './settings.css'

function Toggle({ label, hint, on, onChange }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="setRow">
      <span className="setText">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" className="toggleInput" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

export default function SettingsPage() {
  const s = useSettings()
  const sound = useSound()
  const canBuzz = isNativeApp() || (typeof navigator !== 'undefined' && 'vibrate' in navigator)
  const speeds: [GameSpeed, string][] = [
    ['slow', 'Slow'],
    ['normal', 'Normal'],
    ['fast', 'Fast'],
  ]
  return (
    <div className="shell">
      <AppBar crumbs={<strong>Settings</strong>} />
      <main className="page settingsPage">
        <section className="card setCard">
          <h2>Appearance</h2>
          <div className="setRow">
            <span className="setText">
              <span>Screens</span>
              <small>"Match my phone" follows your phone or computer's dark mode setting.</small>
            </span>
            <div className="segmented" role="radiogroup" aria-label="Appearance">
              {(
                [
                  ['dark', 'Dark'],
                  ['light', 'Light'],
                  ['system', 'Match my phone'],
                ] as [Appearance, string][]
              ).map(([id, name]) => (
                <button key={id} role="radio" aria-checked={s.appearance === id} className={s.appearance === id ? 'on' : ''} onClick={() => setSettings({ appearance: id })}>
                  {name}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="card setCard">
          <h2>Board</h2>
          <div className="themePicker" role="radiogroup" aria-label="Board colours">
            {(Object.keys(THEMES) as BoardTheme[]).map((id) => {
              const t = THEMES[id].t
              return (
                <button key={id} role="radio" aria-checked={s.theme === id} className={s.theme === id ? 'on' : ''} onClick={() => setSettings({ theme: id })}>
                  <svg viewBox="0 0 60 40" aria-hidden="true">
                    <rect width="60" height="40" rx="4" fill={t.wood[0]} />
                    <rect x="3" y="3" width="54" height="34" fill={t.felt[0]} />
                    {[0, 1, 2, 3, 4, 5].map((i) => (
                      <path key={i} d={`M${4 + i * 9} 3 L${8.5 + i * 9} 18 L${13 + i * 9} 3 Z`} fill={i % 2 ? t.dark[0] : t.light[0]} />
                    ))}
                    <circle cx="16" cy="31" r="4.5" fill={t.ck0[1]} stroke={t.ck0Edge} />
                    <circle cx="44" cy="31" r="4.5" fill={t.ck1[1]} stroke={t.ck1Edge} />
                  </svg>
                  <span>{THEMES[id].name}</span>
                </button>
              )
            })}
          </div>
          <Toggle label="Left-handed" hint="Your home board and the bear-off tray go on the left." on={s.leftHanded} onChange={(v) => setSettings({ leftHanded: v })} />
        </section>

        <section className="card setCard">
          <h2>Playing</h2>
          <div className="setRow">
            <span className="setText">
              <span>Game speed</span>
              <small>How fast checkers slide and how long Monty pauses.</small>
            </span>
            <div className="segmented">
              {speeds.map(([id, name]) => (
                <button key={id} className={s.speed === id ? 'on' : ''} onClick={() => setSettings({ speed: id })} aria-pressed={s.speed === id}>
                  {name}
                </button>
              ))}
            </div>
          </div>
          <Toggle label="Play forced moves for me" hint="When there's only one way to play the roll." on={s.autoForced} onChange={(v) => setSettings({ autoForced: v })} />
          <Toggle
            label="Play my move without Confirm"
            hint="The move goes a couple of seconds after you use your last die. Tap Undo in time to change it."
            on={s.autoConfirm}
            onChange={(v) => setSettings({ autoConfirm: v })}
          />
          <Toggle label="Tutor mode against Monty" hint="Warns you before you play a mistake. Each warning counts as a hint." on={s.tutor} onChange={(v) => setSettings({ tutor: v })} />
          <Toggle label="Keep the screen on during games" on={s.keepAwake} onChange={(v) => setSettings({ keepAwake: v })} />
          <Toggle label="Sounds" on={sound} onChange={setSound} />
          {canBuzz && <Toggle label="Vibrate" hint="A short buzz on dice, hits and when it's your turn." on={s.vibrate} onChange={(v) => setSettings({ vibrate: v })} />}
        </section>

        <Reminders />

        <p className="muted setFoot">These settings are saved on this device.</p>
      </main>
    </div>
  )
}
