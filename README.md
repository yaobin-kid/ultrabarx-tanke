# Tank Battle

A turn-based artillery duel built for Android and the Ultrabar / LineOS strip display.

You drive Tank A, the CPU drives Tank B. Adjust your barrel angle, charge the power bar, and lob shells across the sea between two islands. Three hits destroy a tank — win all 20 levels to clear the campaign.

## Screenshots

<p align="center">
  <img src="android/icon/preview.png" width="240" alt="Tank Battle icon" />
</p>

## Features

- Turn-based artillery physics with a sweeping power bar that rewards timing
- 20 hand-tuned levels: wider water gaps, smaller islands and a more accurate CPU as you progress
- Fully procedural battlefield art, particles, smoke and explosions drawn on canvas
- Original sound effects and a looping background soundtrack (no external media needed)
- Keyboard, touch and Ultrabar knob-module controls
- Optimized for 1420 x 280 strip displays, scales to any landscape screen

## Controls

| Action | Keyboard | Touch | Ultrabar knob |
| --- | --- | --- | --- |
| Aim barrel | Up / Down | ▲ / ▼ | Rotate |
| Move tank | Left / Right | ◀ / ▶ | — |
| Fire | Space | Fire button | Press knob |
| Pause | P / Esc | ⏸ | — |
| Mute | M | 🔊 | — |
| Restart round | R (press twice to confirm) | Restart button | — |

## Project layout

```
index.html, style.css, game.js, audio.js   Web game (runs in any modern browser)
audio.js                                   Web Audio sound effects + BGM
docs/音效/                                  Sound effect sources
android/                                   Native WebView wrapper + Ultrabar plugin
  MainActivity.java                        Full-screen WebView host, knob event bridge
  ModuleBridge.java                        Native -> JS event bridge
  UltrabarPluginService.java               Ultrabar plugin registration (KNOB_KEY)
  AndroidManifest.xml                      Package: com.tank.game
  res/mipmap-nodpi/ic_launcher.png         Single 512px launcher icon (all densities)
  build.ps1                                SDK-only build script (no Gradle)
```

## Build

Requirements:

- Windows with PowerShell 5.1+
- Android SDK: build-tools 34.0.0 and 37.0.0, platform android-34
- Android Studio JBR (for `d8` / `jar`) and JDK 8 (for `javac`)

```powershell
# Debug-signed build
powershell -ExecutionPolicy Bypass -File android\build.ps1

# Build and install to the default test device
powershell -ExecutionPolicy Bypass -File android\build.ps1 -Install
```

The output APK is written to `android/build/TankBattle-1.0.0.apk`. Dependencies
listed in `android/build.ps1` are downloaded automatically into `android/libs/`
on the first run.

### Release signing

Release credentials are intentionally kept out of this repository.

1. Create `android/signing.properties`:

   ```properties
   storeFile=C:\path\to\your-keystore.jks
   storePassword=********
   keyAlias=your-alias
   keyPassword=********
   ```

2. Re-run `android\build.ps1`. The script detects the file and signs the APK with
   that key; otherwise it falls back to the debug keystore.

`signing.properties`, `*.jks` and `*.keystore` are ignored by Git. Back up your
keystore and passwords — losing them makes store updates impossible.

## Privacy

Tank Battle collects no personal data, has no ads and no third-party analytics.
See [PRIVACY.md](PRIVACY.md) for details.

## License

All rights reserved unless a license file is added to this repository.
