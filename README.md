# ReachPanel

Assistive virtual keyboard for Windows — built for users with severe motor disabilities who operate a touchscreen (wheelchair-mounted or school laptop) while applications run on the PC.

[License: MIT](LICENSE)
[Platform: Windows](#requirements)
[Build](https://github.com/pountzas/reach-Panel/actions/workflows/build.yml)

Built with Tauri, React, Rust, and SQLite. An optional Android tablet companion provides trackpad, numpad, and remote typing over the local network.

## Download (Windows)

Get `ReachPanel-Setup.exe` or `ReachPanel.msi` from **https://reachpanel-companion.vercel.app/** or from [GitHub Releases](https://github.com/pountzas/reach-Panel/releases).

1. Download the latest Setup.exe or MSI.
2. Run the installer. On older Windows builds, you may need the [WebView2 runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/).
3. Open the app on your accessibility touchscreen, select a profile in Settings, and position the window on the correct display.

In the app, **Settings → About** and **Settings → Companion** also open this downloads site.

## Install & connect the Android companion

The companion turns an Android tablet into a control surface (keyboard, trackpad, numpad, dictation, suggestions). The Windows host still injects keystrokes and mouse events into the focused app. Teaching / Music stay on Windows only.

Pairing stays in **Settings → Companion** (Start bridge / QR). The Companion mode tablet stays unavailable until the bridge is running or a tablet is paired. When a tablet connects, Companion becomes the selected mode and the host switches to FAB mode (the collapsed floating button). Disconnect restores the previous mode and its collapsed or expanded state but keeps the bridge running (reconnect without tapping Companion again). Tapping Standard, Focus, Mic, or Teaching — or **Stop** — stops the bridge.

### 1. Install ReachPanel on Windows

Use the downloads page or a [GitHub release installer](https://github.com/pountzas/reach-Panel/releases). Contributors can run `npm run tauri dev` (the companion bridge can start from Settings).

### 2. Install the companion on an Android tablet

**Caregivers:** the same downloads page has the APK and the Windows installers:

**https://reachpanel-companion.vercel.app/**

Scan this QR on the tablet to open that page, then tap **Download APK**:

<img src="docs/images/companion-apk-qr.png" alt="QR code for the ReachPanel downloads page" width="220" />

1. Open the link (or scan the QR) on the tablet and tap **Download APK**.
2. Allow installs from the browser if Android prompts (unknown apps).
3. Install and open ReachPanel Companion.

Tablets are required. Phone-sized devices can install the APK but are blocked when the app launches.

**Contributors:** run from source with Expo Go or a local dev build — see [companion/README.md](companion/README.md) (`npx expo start`, `npx expo run:android`, or EAS).

### 3. Connect over Wi‑Fi (default)

1. Put the PC and tablet on the **same local network**.
2. On Windows: ReachPanel → **Settings → Companion**.
3. Click **Start bridge** (local WebSocket, typically port **17890**).
4. Show the QR if needed; use **New pairing code** to refresh it.
5. On the tablet: **scan the QR**, or paste JSON via **Copy pairing JSON** on the host.
6. Host session should show **Active**; the tablet shows keyboard / trackpad / numpad / dictation / suggestions.

### 4. Connect without Wi‑Fi (USB tether)

1. On the tablet: **Settings → Network → Hotspot & tethering → USB tethering**.
2. Connect tablet ↔ PC with a **data** USB cable (not charge-only).
3. On the host Companion page: **New pairing code** so the QR uses the USB network IP (often `192.168.42.x` or `192.168.137.x`).
4. Scan the updated QR (or paste JSON) on the tablet — same protocol as Wi‑Fi.
5. Already paired? A new QR updates the IP and reconnects when the host ID matches.

### 5. After you are connected

- Use the tablet for pointer (trackpad / numpad) and typing; the PC injects into the focused window.
- Tablet dictation still uses the tablet mic and the host Groq path. The PC Mic button does not. A saved `groqApiKey` in the profile is still read by the companion; there is no Settings field for it.
- Revoke tablets under Settings → Companion → paired devices.

### Companion troubleshooting

- Bridge stopped → **Start bridge** again.
- Pairing fails → same LAN or USB tether; refresh with **New pairing code**; allow local inbound traffic if a firewall blocks the bridge port.
- Expo / audio module errors → [companion/README.md](companion/README.md) troubleshooting.

## Screenshots


| Main layout          | Modes / Teaching | Settings / Companion |
| -------------------- | ---------------- | -------------------- |
| Main keyboard layout | Focus or Teaching | Settings + companion QR |


*Replace with captures from your release build when ready — see [docs/images/README.md](docs/images/README.md).*

## Designs

- [**reach-Panel**](https://app.paper.design/file/01M8BVDKBNP62R9FWZBSCHANNJ) on Paper — capture of the current Windows host UI (**v0.19.3**) as a design baseline, not a redesign. The Android companion screens are on their own page in the same Paper file.
- Paper files are **private**; you need access to Nikos's Paper account to open them.
- Repo references (screen list and tokens from the codebase): [design/baseline/inventory.md](design/baseline/inventory.md), [design/baseline/tokens.md](design/baseline/tokens.md).

## Features

### Modes

- **Standard** — full typing keyboard and predictive suggestions
- **Focus** — focus-driven keyboard (shows when a text field is focused); collapses to a branded FAB when idle; optional transparent outlined keys (white / dark gray / silver). Collapsed **R** opens a mode menu (Show keyboard, modes, Close app) without opening Settings
- **Mic** — Focus layout that stays collapsed; mic FAB above Settings arms when a text field is focused (no keyboard auto-show); **R** opens the same mode menu (Show keyboard restores the keyboard; Close app quits). The PC Mic button has no recording overlay; only the companion tablet shows one while its mic is active.
- **Teaching** — fullscreen work area; switch Language / Music / Math from the lesson section header. Music: piano/synth (2–5 octaves), partiture, built-in songs and file import, resizable lesson split. Language: left Spelling / Free write tab rail; Spelling (Play to spell from built-in or custom lists, optional Greek tone checking) and Free write (notepad + PDF library/viewer); Math is a placeholder for now. In Language/Math, the keyboard header can Minimize/Restore keys or use Focus auto-minimize (not saved across restart). **Settings → Visible sections → Show input helpers in Teaching mode** shows or hides the suggestions bar and mic while Teaching is active (live input preview stays off in Teaching).

### Keyboard

- System-wide keyboard injection with sticky modifiers
- Colors, opacity, and panel-driven key sizing
- **Keyboard font size** — **Settings → Appearance** slider, 14–29 px (≈80%–160% of the 18 px default; default unchanged); scales keyboard and numpad labels, clamped to fit the key height; not synced to the tablet companion
- Fn key on the bottom row maps number keys 1–0 and `-` `=` to F1–F12
- Language switch key with country flag icons (follows installed Windows keyboards)
- On-screen layout override (auto / QWERTY / QWERTZ / AZERTY / Greek)
- Predictive text with offline word packs (English bundled; other languages downloadable), learns from typing, disable toggle; in Teaching, suggestions also work for Spelling and Free write when helpers and suggestions are on
- Dictation key beside Right Ctrl (see Voice typing below); show/hide the mic key under **Settings → Visible sections**
- **Input preview** — when an external text field is targeted, a live ~320×48 strip follows the writing caret (clamped inside the field so a tall textarea is not shrunk to a postage stamp) on the keyboard toolbar. Toggle under **Settings → Visible sections → Live input preview** (on by default). Disabled entirely while a Teaching session is active (no capture). While a companion tablet session is active, the same strip is streamed to the tablet keyboard instead of the minimized host UI. Protected or DRM content may appear black; some custom controls may not expose a usable screen region. If Windows cannot exclude the panel from capture, a desktop fallback frame that would include the panel is dropped and the strip shows "Preview unavailable".
- Special keys use symbols (Enter ↵, Shift ⇧, Backspace ⌫, Space ␣)
- Backspace press-and-hold repeats like a Windows keyboard (~500ms delay, then ~33ms)
- Right-click / long-press context menus are suppressed on the keyboard and main app surface

### Windows integration

- **Taskbar position** — **Settings** moves the taskbar on the **accessibility monitor** (the display selected in Settings) between **top** and **bottom** only. On extended desktops each monitor can have its own taskbar edge; on mirrored/duplicate setups all copies of that display update together. **Windows 10:** top/bottom via StuckRects. **Windows 11:** top when the OS still honors StuckRects / `TaskbarLocation` (verified via live tray geometry after Explorer restart). Builds that reject the move fail without a false success and may open **Settings → Personalization → Taskbar**. Explorer restarts when a change is attempted.

### Android tablet companion

- Pair via Settings → Companion (QR, paste JSON, or USB tether)
- Tablet: keyboard, trackpad (tap-to-click), numpad, dictation, suggestions
- Keyboard tab shows the live host input-preview strip between suggestions and keys, and a language control that lists/switches installed Windows keyboards (same system language switch as the host Lang key)
- Host-only injection; Teaching / Music remain on Windows

### Voice typing (Windows)

- Mic key on the keyboard (right of Right Ctrl), and the Mic button in Mic mode
- Refocuses the last text field, then sends **Win+H** (Windows Voice typing) by default, or the shortcut chosen under **Settings → Keyboard → Mic button sends**
- Language follows the Windows speech language pack, not an in-app recognizer
- If no text field is remembered, the control stays disabled and its label asks you to select a text field

Install a speech language under **Settings → Time & language → Speech**, and turn on online speech recognition if Windows asks for it.

The Mic button starts Windows Voice typing. ReachPanel does not ship its own PC speech recognizer.

For languages Windows Voice typing may not support, including Greek, [FU Flow](https://github.com/Breakzoras/fuck-you-flow) is a free, open-source dictation app for Windows 10 and 11. It transcribes on your PC by default and needs no account for local dictation.

Install FU Flow separately. Click the text field you want, press Right Alt, speak, then press Right Alt again. The text is inserted at the cursor. Escape cancels. Hold-to-talk uses Ctrl+Win by default. You can change these shortcuts in FU Flow's Settings.

The ReachPanel Mic button sends Win+H by default. To have it start FU Flow instead, open **Settings → Keyboard → Mic button sends** and choose **Right Alt (FU Flow)**, which sends FU Flow's default shortcut. If you changed FU Flow's shortcut, choose **Custom key…** and use **Record shortcut…** to match it. The custom shortcut has to be a toggle (tap) shortcut. Hold-to-talk is not supported. The Right Alt preset may trigger a Windows password confirmation.

### Profiles & accessibility

- Named file-based profiles (create, save, load, wipe)
- Multi-monitor detection and positioning
- Color profiles
- In-app update check and prompt
- About section (version and links)
- UI languages: English, Greek, German, French, Italian, Spanish, Portuguese

## Requirements

**Windows 10 or 11 only.** ReachPanel is not supported on macOS — touchscreens on macOS expose only single-point touch, which breaks the multi-touch layout and monitor targeting this app requires.

Companion: Android tablet on the same LAN as the PC, or USB tethering. See [Install & connect the Android companion](#install--connect-the-android-companion).

For development:

- Node.js 22+
- Rust (via [rustup](https://rustup.rs/))
- Visual Studio Build Tools with the C++ workload

## Development

```bash
npm install
npm run tauri dev
```

For Rust builds on Windows, ensure the MSVC environment is active. If `link.exe` is not found, run from a Developer Command Prompt or use:

```bat
"C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat"
```

Companion app: [companion/README.md](companion/README.md).

Logs, crash sidecars, and the privacy rule: [docs/logging.md](docs/logging.md). Settings → Tools & maintenance can open the logs folder or copy a diagnostics report. Release builds with `REACH_SUPABASE_URL` and `REACH_SUPABASE_ANON_KEY` also show **Send logs**.

### Branding / app icons

Master logo: [`design/reachpanel-logo.svg`](design/reachpanel-logo.svg). See [`design/README.md`](design/README.md) to regenerate `design/app-icon.png`, `src-tauri/icons/`, and the companion launcher assets (`npm run generate:brand-icons`, then `npm run tauri -- icon design/app-icon.png`).

### Public install site (Vercel)

[docs/install/index.html](docs/install/index.html) is the dual-platform downloads page (Windows + Android). It deploys to Vercel and loads versions and hrefs from public Blob `downloads/latest.json` (that pathname only, not Tauri `updater/latest.json`). If a platform is missing from that file, the page keeps the shipped fallback links and QR visible.

Windows release CI uploads `ReachPanel-Setup.exe` and `ReachPanel.msi`, then merge-patches the Windows section of the manifest. Android CI uploads `ReachPanel-Companion.apk` and merge-patches the Android section. Both need `BLOB_READ_WRITE_TOKEN`.

One-time GitHub Actions secrets (Settings → Secrets and variables → Actions):

| Secret | Purpose |
| ------ | ------- |
| `EXPO_TOKEN` | EAS build auth |
| `EAS_PROJECT_ID` | Expo project (run `eas init` inside `companion/` — do not invent a UUID) |
| `VERCEL_TOKEN` | Vercel deploy |
| `VERCEL_ORG_ID` | Vercel team / user |
| `VERCEL_PROJECT_ID` | Vercel project for `docs/install` |
| `BLOB_READ_WRITE_TOKEN` | Upload Windows installers and the APK to Vercel Blob (required for both release workflows) |

`INSTALL_APK_PUBLIC_URL` is optional legacy only. The page no longer gets CTA hrefs from that variable.

Before the first CI run, inside `companion/`: `eas init` and `eas credentials` for Android signing.

## Build from source

```bash
npm run tauri build
```

Installers and executables are written to:

```
src-tauri/target/release/bundle/
```

## Releases

Windows installers are built in CI and published automatically when a [release-please](https://github.com/googleapis/release-please) Release PR is merged on `main`. Development happens on `dev`; merging `dev` → `main` opens the Release PR. See [CONTRIBUTING.md](CONTRIBUTING.md) for the full branch and versioning workflow.

## Architecture


| Path                                 | Responsibility                                                       |
| ------------------------------------ | -------------------------------------------------------------------- |
| `src/`                               | React frontend (keyboard, modes, teaching, settings, companion UI)   |
| `src-tauri/src/input/`               | Keyboard/mouse injection (Windows `SendInput`)                       |
| `src-tauri/src/window/`              | Monitor enumeration and taskbar-aware layout (Windows APIs)          |
| `src-tauri/src/tts/`                 | Text-to-speech (Windows SAPI / WinRT)                                |
| `src-tauri/src/stt/`                 | Companion tablet speech (not the PC Mic button)                      |
| `src-tauri/src/db/`                  | SQLite persistence (profiles and settings)                           |
| `src-tauri/src/prediction/`          | Predictive text + word-pack install/download                         |
| `src-tauri/src/companion/`           | Android tablet WebSocket bridge (pairing, session, dispatch)         |
| `src-tauri/src/profiles/`            | File-based named profiles                                            |
| `companion/`                         | Expo Android companion app                                           |
| `src-tauri/resources/wordpacks/`     | Bundled English dictionary                                           |
| `wordpacks-dist/`                    | Downloadable packs for GitHub `wordpacks-v1` release                 |
| `docs/accessibility-requirements.md` | Target users and acceptance criteria                                 |
| `docs/logging.md`                    | Log location, files, unclean-session reading, privacy rule           |

## Roadmap

- iOS companion (TestFlight)

## Known limitations

- Input injection does not work into elevated (admin) applications or UAC prompts
- PC Voice typing follows the Windows speech language pack (Win+H). Greek needs that pack installed in Windows
- For Greek and other languages Windows Voice typing may not support, [FU Flow](https://github.com/Breakzoras/fuck-you-flow) is documented under [Voice typing](#voice-typing-windows).
- The tablet companion still has its own Groq dictation path
- Companion needs the same LAN or USB tether; Teaching / Music are not available on the tablet

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/accessibility-requirements.md](docs/accessibility-requirements.md) before opening a pull request.

Please read our [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

To report a security vulnerability, see [SECURITY.md](SECURITY.md).

## License

MIT — see [LICENSE](LICENSE).

## Disclaimer

This is assistive software, not a medical device. Test thoroughly with your own hardware and accessibility setup before relying on it in daily use.
