// Dark or light screens. index.html sets the theme before the app loads (so there's
// no flash of the wrong colours); this keeps it in step with the setting and, for
// "match my phone", with the system's own setting.
import { getSettings, subscribeSettings, type Appearance } from './store'

const dark = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches

export const resolveAppearance = (a: Appearance, systemDark: boolean): 'dark' | 'light' => (a === 'system' ? (systemDark ? 'dark' : 'light') : a)

function apply() {
  const t = resolveAppearance(getSettings().appearance, dark())
  document.documentElement.dataset.theme = t
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#f4f2ee' : '#0e1014')
}

export function startAppearance() {
  apply()
  subscribeSettings(apply)
  matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', apply)
}
