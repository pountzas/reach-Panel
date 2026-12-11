# ReachPanel Companion (tablet)

Android-first Expo app that drives the Windows ReachPanel host over a local WebSocket bridge.

For the caregiver-facing install and pairing walkthrough (Wi‑Fi + USB tether), see the root [README — Install & connect the Android companion](../README.md#install--connect-the-android-companion).

## Prerequisites

- Node 22+
- Android tablet or emulator (SDK 58 Expo Go **or** a local development build)
- ReachPanel host running; start the companion bridge from **Settings → Companion** or the Companion mode tablet

## Run on device (recommended: Expo Go)

Dictation uses `expo-audio`, which is included in Expo Go for SDK 58. You do **not** need a custom native build for local dictation.

```bash
# Terminal 1 — Windows host
cd ..
npm run tauri dev
# Then Settings → Companion → Start bridge (watch for pairing QR / payload)

# Terminal 2 — tablet app
cd companion
npm install
npx expo start
```

On the tablet:

1. Install **Expo Go** from the Play Store (must be recent enough for SDK 58).
2. Scan the Metro QR / open the project in Expo Go.
3. Pair with the host: scan the host Settings → Companion QR, or paste pairing JSON.

If Metro was already running against an old `expo-av` bundle, clear cache once:

```bash
npx expo start -c
```

## Development / production APK (dev client)

Use a development build when you need a sideloadable APK or native modules beyond Expo Go.

```bash
cd companion
npm install

# Generates android/ (CNG) and installs a debug build on a USB-connected device/emulator
npx expo run:android

# Then start Metro against that install
npx expo start --dev-client
```

Optional EAS cloud build (requires an Expo account + `eas.json`):

```bash
npx eas build -p android --profile development
```

After changing native plugins (`app.json` → `plugins`), rebuild:

```bash
npx expo prebuild --clean
npx expo run:android
```

## What works

- Tablet-only gate
- QR scan + paste pairing JSON (host Settings → Companion shows QR)
- Auth + credential persistence + reconnect
- Keyboard, trackpad (tap-to-click), numpad
- Live host input-preview strip on the keyboard tab (between suggestions and keys)
- Language control that lists/switches installed Windows keyboards
- Prediction suggestions
- Collapsed FAB mode
- Profile sync panel (`profile.snapshot`)
- Dictation (tablet mic via `expo-audio` → host Groq STT → type-back)
- USB tether checklist + IP refresh (same protocol)

## Not yet

- iOS TestFlight
- Play Store listing

Caregivers get Windows installers and the tablet APK from the same downloads page: **https://reachpanel-companion.vercel.app/** (see root [README - Install & connect the Android companion](../README.md#install--connect-the-android-companion)). The APK button and QR stay on that page even if the latest version list is briefly missing Android.

## Regenerating launcher icons

Brand art lives in the repo root at [`design/reachpanel-logo.svg`](../design/reachpanel-logo.svg). From the **repo root** (not `companion/`):

```bash
npm run generate:brand-icons
```

That refreshes:

- `assets/icon.png` — 1024×1024 logo on `#121820`
- `assets/android-icon-foreground.png` — transparent, logo in the central 66% safe zone
- `assets/android-icon-background.png` — flat `#121820` (keep in sync with `app.config.ts` → `android.adaptiveIcon.backgroundColor`)
- `assets/android-icon-monochrome.png` — white-on-transparent silhouette for Android 13+ themed icons

`favicon.png` and `splash-icon.png` are separate; this script does not touch them. After changing icons, rebuild a native install (`npx expo run:android` or EAS) so the launcher picks up the new assets.

## Troubleshooting: `ExponentAV` / native module errors

SDK 58 (like SDK 57) does not ship `expo-av`. This app uses `expo-audio` instead. If you still see `cannot find native module ExponentAV`:

1. Confirm `companion/package.json` has `expo-audio` and **not** `expo-av`.
2. Restart with a clean cache: `npx expo start -c`.
3. Fully close Expo Go (or uninstall an old custom `com.reachpanel.companion` APK) and reopen.
4. For a custom APK only: rebuild with `npx expo run:android` so native code matches JS.
