# Japanese speaking practice

A personal app for saying everyday Japanese out loud. It gives you a situation and a listener (your child, a friend, another parent), you answer in Japanese, and it grades the answer and brings it back when you are about to forget it.

## Why I built it

Translation apps give you *a* translation, but they can often be overly literal and unnatural to how a native speaker would actually say it. This is because context is often critical. Further, they don't give you a way to practice so often times you forget what you looked up and have to look it up again.

I wanted a tool where the context is part of the question, and where the answer goes straight into a study system instead of getting lost in a chat window. I use it for the phrases I actually need, like talking to my son, and that makes it a much better study deck than anything pre-made.

## What it does

- **Practice.** A daily session of up to 25 prompts, 5 of them new. You answer in your own words and any natural answer is accepted. Romaji turns into hiragana as you type.
- **Speaking.** Record your answer, check what was heard, then have it graded. Play yourself back and hear the example. Recordings are not saved.
- **Grading that separates mistakes from taste.** Real mistakes, the wrong tone for the listener, and optional style tips are shown separately. Style never lowers the grade, and you can overrule any grade.
- **Translate and check.** Three natural options for an English phrase, or feedback on Japanese you wrote, for the listener you choose. Save the good ones.
- **Honest labels.** Japanese written by a model says "Unverified" until you record who checked it.
- **Scheduling.** FSRS-6. A missed week does not pile up: sessions stay capped and new phrases wait.
- **Safe data.** Phrases and history live on the device and work offline. A copy goes to your own database after each session, and you can export or import a file.

**Stack:** TypeScript, React 19, Vite, vite-plugin-pwa, ts-fsrs, IndexedDB, Vercel Functions, Claude API, Gemini speech to text, Neon Postgres, Oxlint, Playwright.

## Run it locally

Use Node.js 24 or later.

```bash
npm install
cp .env.example .env.local   # then fill it in
npm run dev
```

Stop and start `npm run dev` after editing `.env.local`. Without any settings the app still works: you compare your answers yourself instead of having them graded.

## Put it online

In Vercel, under Settings, Environment Variables, add the names in [`.env.example`](.env.example) for Production and Preview, then deploy. Open the app, go to Settings, and sign in with your passcode.

## Checks

```bash
npm test                 # scheduling, backups, server, response checks
npm run test:ui          # main flows in a browser (npx playwright install chromium first)
npm run lint
npm run build
npm run eval:grader      # the real grader on tests/grader/cases.json; uses API credit
```

Run `eval:grader` whenever the grading prompt or model changes. Add a model name to compare: `npm run eval:grader -- claude-sonnet-5-6`.

## Android app (paused)

The Capacitor build in `android/` cannot reach the server functions yet, so grading and translation do not work there. Use the web app and "Add to Home screen" instead. To move cards from the Android app, export a backup there and import it in the web app under Settings.

### Build notes

1. Install [Android Studio](https://developer.android.com/studio) 2025.2.1 or newer. Let its setup wizard install the Android SDK and bundled JDK. This project uses Capacitor 8.6, Java 21, compile/target SDK 36, minimum SDK 24 (Android 7).
2. In Android Studio → Settings → Android SDK, install Android SDK Platform 36, SDK Build Tools, and Platform Tools. Set Gradle JDK to the bundled JDK (21 or newer).
3. In this project, run `npm ci` then `npm run android:open`. This builds the Android interface, syncs plugins/assets, and opens the native project. Let Gradle finish syncing.
4. On your phone, enable Developer options (tap Build number seven times in Settings → About phone), then enable USB debugging. Connect by USB and accept the debugging authorization on your phone.
5. Choose your phone in Android Studio's device selector and press Run. The app installs with its own launcher icon.

For a transferable debug APK, run `npm run android:debug`. The file is `android/app/build/outputs/apk/debug/app-debug.apk`. On macOS command-line builds may need:

```sh
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
export ANDROID_HOME="$HOME/Library/Android/sdk"
export PATH="$ANDROID_HOME/platform-tools:$PATH"
npm run android:debug
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Alternatively copy the APK to your phone, open it, and allow installation from that source if Android requests it. USB/Android Studio installation is the recommended development route. Device-managed installation restrictions may vary.

## Move your existing cards

Open the updated web app on the **same URL/browser where your cards are stored**. Settings → Export card backup. Transfer that JSON file to your phone, then in the Android app choose Settings → Import card backup. Every card field, including scheduling history, is preserved. Existing IDs win; duplicates are skipped and counts are shown. Invalid files are rejected before saving. Anki export remains available but is not a full backup.

Browser and Android storage are separate. Enter your provider keys again in Android Settings. Keys are kept in localStorage and sent directly to providers; this is not encrypted secure storage. JSON card backups exclude credentials. Android automatic app backup is disabled to avoid backing up keys. Keep your JSON backups safe: uninstalling or clearing application storage removes local cards and keys.

## Personal release and updates

For a durable personal release, run `npm run android:open`, then Android Studio → Build → Generate Signed App Bundle / APK → APK. Create a keystore **outside this repository**, store its passwords safely, and choose the release build. Keep the keystore backed up: future APKs must use the same application ID and signing key. Increment `versionCode` and `versionName` in `android/app/build.gradle` before releasing an update. Never commit keys, signing passwords, or `local.properties`.

Install signed updates with `adb install -r /absolute/path/to/release.apk`. Debug and release signatures differ, so a first switch from debug to release may require uninstalling the debug app: export your cards first and import them afterward. Android updates require rebuilding and reinstalling; web/PWA service-worker updates do not update the native app.

## Android checks

```sh
npm run android:sync
npx playwright install chromium
npm run test:ui
```

Native HTTP, external links, Back, keyboard insets, offline cold launch and file sharing still require Android device testing.
