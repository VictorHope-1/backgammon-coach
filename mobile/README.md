# Gammonly phone apps

The Android and iPhone apps are the web app (`web/`) wrapped with
[Capacitor](https://capacitorjs.com). The app's pages ship inside the app; it talks
to the hosted server (`https://frosty-grove-201.fly.dev`, set with `VITE_APP_SERVER`
at build time) for accounts, friend games and Monty.

What the apps add over the website:

- **Offline engine.** With no signal, the app uses wildbg (an MIT/Apache-licensed
  engine compiled to WebAssembly, in `web/src/offline/`) on the phone itself, so you
  can still play the bot, get hints and review games. Reviews made that way are
  marked and checked again by Monty once you're online. gnubg never goes into the
  app: it stays on the server (GPL).
- Everything is on the phone, so the app opens instantly and puzzles work offline.

## Building

Needs Node 24.

```sh
cd web
npm ci
npm run build
npx cap sync          # copies web/dist into mobile/android and mobile/ios
npx cap open android  # Android Studio
npx cap open ios      # Xcode (Mac only)
```

GitHub builds a debug APK on every push that changes the app: open the
"Phone apps" run in the Actions tab and download `gammonly-android-debug` from
Artifacts. On an Android phone, open the APK to install it (allow installs from
your browser or Files app when asked).

The iPhone build check only runs when started by hand (Actions, "Phone apps",
Run workflow, tick "Also build the iPhone app"), as macOS minutes cost more.

## Before the stores (Victor's steps)

1. **App id.** It's `uk.gammonly.app` in `web/capacitor.config.ts` and the Android
   and Xcode projects. It can't change after the first upload, so change it now if
   you'd rather something else (for example a domain you own, reversed).
2. **Google Play:** a developer account (one-off fee), then an upload key:
   `keytool -genkey -v -keystore gammonly-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`.
   Keep the file and passwords safe and out of the repo. Build a release bundle in
   Android Studio (Build, Generate Signed App Bundle).
3. **App Store:** an Apple Developer Program membership, then in Xcode set the Team
   under Signing & Capabilities, and Product, Archive, Distribute.
4. **Store listings** need the privacy notice at `/privacy.html` on the hosted site
   and say accounts can be deleted in the app (Account page). Both are done.
5. **Turn reminders** in the apps need Firebase (Android) and an APNs key (iPhone);
   not set up yet. The website's reminders still work in the browser.
6. Passkeys only work on the website: the apps sign in with PIN or password.
