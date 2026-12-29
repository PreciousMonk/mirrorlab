# MIRRORLAB

**100% offline behavioral self-discovery arcade — Web & Android.**

No questionnaires. No horoscope fluff. No internet connection. **MIRRORLAB** runs six short interactive experiments inspired by cognitive and behavioral science, measures what you *actually* do under risk, uncertainty, sunk costs, betrayal, impulse, and waiting, and builds a grounded **Personal Decision Blueprint**.

## Download

- **Android APK (`v1.0.0`):** [Download from GitHub Releases](https://github.com/PreciousMonk/mirrorlab/releases/latest) (`mirrorlab-v1.0.0.apk`, Android 8.0+)
- **Desktop / Browser Offline File:** Download `mirrorlab-offline.html` from the same release and double-click it in any browser.

### Installing the Android APK
1. Download **`mirrorlab-v1.0.0.apk`** on your Android phone from [Releases](https://github.com/PreciousMonk/mirrorlab/releases/latest).
2. Tap the downloaded APK file.
3. If prompted, allow your browser/file manager to **Install unknown apps** for this install.
4. Launch **MIRRORLAB** — works immediately in airplane mode.

## Privacy & Zero-Internet Guarantee

- **No `INTERNET` permission** in [`AndroidManifest.xml`](android/app/src/main/AndroidManifest.xml) — only `VIBRATE` for native haptic feedback.
- The Android shell serves the bundled HTML/CSS/JS locally through `WebViewAssetLoader` and blocks all external URL navigation.
- Session history, mood tags, and Blueprints live strictly inside your device's local storage.
- No analytics, no ads, no accounts, no external fonts or CDNs.

## The 6 Behavioral Experiments

| # | Experiment | What It Measures |
|---|---|---|
| 01 | **Pressure Balloon** | Risk appetite, burst tolerance, and post-loss pullback vs. chasing across 8 balloons |
| 02 | **Shifting Vaults** | Exploration vs. exploitation across 18 pulls with a hidden payout shift on Turn 11 |
| 03 | **Funding Table** | Sunk-cost detachment across 2 healthy positive-EV projects and 2 failing traps |
| 04 | **Reciprocity Table** | Opening trust, retaliation, forgiveness, and fairness boundaries in 2 ultimatum splits |
| 05 | **Signal Brake** | Go/No-Go impulse control, Stroop word-vs-ink interference, ms speed, and post-error slowing |
| 06 | **Wait & Mystery** | Real-time delay discounting (5–15s live waits with bailout) and known vs. unknown-odds urns |

## Decision Blueprint Features

- **6-Axis Radar Chart** — Risk Appetite, Exploration, Loss Detachment, Cooperative Trust, Impulse Control, and Horizon & Odds
- **Grounded Analysis** — Data-backed observations citing your actual metrics, 3 strengths, 3 watch-outs, and tailored reflection prompts highlighting contradictions in your choices
- **Session Comparison** — Tag your mood (`Calm`, `Tired`, `Stressed`, etc.) and overlay any past run on your radar chart with exact axis deltas
- **Export & Share** — Native Android Share Sheet (Markdown/JSON) on mobile; clipboard copy & file download on desktop
- **Procedural Audio & Haptics** — Built-in Web Audio API synthesizer + native Android vibration cues

## Local Development & Builds

Requirements: **Node.js 18+** (zero npm packages required).

```bash
# Run automated profiler & scenario tests
npm test

# Build standalone offline HTML & sync android/app/src/main/assets/mirrorlab.html
npm run build

# Serve locally on http://127.0.0.1:3460
npm start
```

### Android APK Build
Requires **JDK 17**, **Gradle 8.13**, and **Android SDK 35** (`android/local.properties` pointing to your SDK):

```bash
npm run build
cd android
gradle assembleRelease
```

The release-signed APK is written to `android/app/build/outputs/apk/release/app-release.apk`. Signing keystores (`android/keystore/` and `keystore.properties`) are strictly gitignored.

## License

MIT © 2026 PreciousMonk
