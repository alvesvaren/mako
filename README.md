# Mako

Minimal, fast Jellyfin client for Android TV. Expo SDK 58 + react-native-tvos 0.88, Media3 playback via `expo-video`.

- Sign-in is Quick Connect only; the server address is typed once.
- Seerr is found automatically (Streamyfin plugin config → manual address in Settings → Jellyfin host on :5055) and signed in without a password by approving a Seerr-initiated Quick Connect request with the app's own Jellyfin token.
- ASS/SSA subtitles are rendered by libass through [ass-media](https://github.com/peerless2012/libass-android), the same setup as the Fladder client. expo-video is patched (`patches/expo-video@58.0.13.patch`) to build its ExoPlayer and MKV extractor with it, and is built from source (`expo.autolinking.android.buildFromSource` in `package.json`) because SDK 58 otherwise links a prebuilt AAR that ignores the patch.
- Titles requested in Seerr but not yet in the library (awaiting approval, downloading, or unreleased) show up as *Snart tillgängligt* at the bottom of the home screen, with the premiere or next episode's air date when TMDB has one.
- The device profile (`src/lib/jellyfin/device-profile.ts`) is built from what the TV reports through a local native module (`modules/mako-codecs`): hardware video decoders with their max size and 10-bit support, audio decoders, HDMI passthrough (AC3/EAC3/DTS/TrueHD to a receiver) and the display's HDR formats. Jellyfin then transcodes or tone-maps only what the TV really can't handle. Without the module it falls back to a MediaTek-tuned profile.

## Develop

```bash
source ~/Android/env.sh
pnpm install
pnpm prebuild                       # regenerates android/ for TV (EXPO_TV=1)
cd android && ./gradlew app:assembleDebug -PreactNativeArchitectures=armeabi-v7a
```

The TV (TCL, Android TV 14) is 32-bit ARM, hence `armeabi-v7a`. Rebuild native code only after adding a package with native code; JS changes hot-reload.

Fast refresh remounts the player and can leave a stale ExoPlayer behind; force-stop the app before judging playback. For real-world speed, install a release build (signed with the debug key, no Metro needed):

```bash
cd android && EXPO_TV=1 NODE_ENV=production ./gradlew app:assembleRelease -PreactNativeArchitectures=armeabi-v7a
adb install -r app/build/outputs/apk/release/app-release.apk
```

### CI builds

`.github/workflows/android-apk.yml` builds the same release APK (`armeabi-v7a`, signed with the template debug key) on every push to `main`, on pull requests, and on demand. Download it from the run's *Artifacts*.

### ADB under WSL

The daemonized adb server hangs under WSL mirrored networking, so run it in the foreground without mDNS:

```bash
ADB_MDNS=0 adb nodaemon server &
adb connect 192.168.1.160:5555
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:8081 tcp:8081
pnpm start --localhost
adb shell am start -a android.intent.action.VIEW -d "exp+mako://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081" se.alve.mako
```
