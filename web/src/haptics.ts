// A short buzz on phones: hits, dice and "your turn". Off in settings, or where the
// device can't vibrate (iPhone browsers can't; the iPhone app can).
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { isNativeApp } from './platform'
import { getSettings } from './settings/store'

export type Buzz = 'tap' | 'hit' | 'dice' | 'turn'

const PATTERN: Record<Buzz, number | number[]> = { tap: 8, hit: [18, 40, 18], dice: 14, turn: [10, 60, 10] }

export function buzz(kind: Buzz) {
  if (!getSettings().vibrate) return
  try {
    if (isNativeApp()) {
      if (kind === 'hit') Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {})
      else if (kind === 'turn') Haptics.notification().catch(() => {})
      else Haptics.impact({ style: ImpactStyle.Light }).catch(() => {})
      return
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(PATTERN[kind])
  } catch {
    // no vibration here
  }
}
