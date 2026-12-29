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

## Updating the Android app

Once the signing key below is set up, every merge to `main` also builds the APK and
puts it on the site at `/android` (with `/android/version.json`). The app checks that
file when it opens and shows "New version, tap to update"; tapping it opens the
download page in the phone's browser. Android installs the new APK over the old one
and keeps everything, as long as both were signed with the same key.

The version number is the number of commits on the branch, so each build is newer
than the one before.

### The signing key (one-off)

Make a key once and keep it safe (if it's lost, everyone has to uninstall and
reinstall once to move to a new one):

```
keytool -genkeypair -keystore gammonly.jks -alias gammonly -keyalg RSA -keysize 2048 \
  -validity 10000 -dname "CN=Gammonly" -storepass <password> -keypass <password>
gh secret set ANDROID_KEYSTORE --repo VictorHope-1/backgammon-coach < <(base64 -w0 gammonly.jks)
gh secret set ANDROID_KEYSTORE_PASSWORD --repo VictorHope-1/backgammon-coach --body '<password>'
```

On Windows PowerShell, use `[Convert]::ToBase64String([IO.File]::ReadAllBytes("gammonly.jks")) | gh secret set ANDROID_KEYSTORE --repo VictorHope-1/backgammon-coach`.

Without the secrets, the Actions builds still work but each one has its own key, so
you'd have to uninstall before installing a new one, and the site has no APK.

This key is for installing the APK directly. Google Play uses its own upload key.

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
