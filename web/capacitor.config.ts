// The phone apps: the same web app, bundled into an Android and an iOS shell with
// Capacitor. The pages come from the phone; the app talks to the hosted server
// (VITE_APP_SERVER, see src/platform.ts) and falls back to the offline engine with
// no signal. See ../mobile/README.md for building and releasing them.
import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'uk.gammonly.app',
  appName: 'Gammonly',
  webDir: 'dist',
  backgroundColor: '#0e1014',
  android: { path: '../mobile/android' },
  ios: { path: '../mobile/ios' },
}

export default config
