# Mako

Minimal, fast Jellyfin client for Android TV. Expo SDK 58 + react-native-tvos 0.88, Media3 playback via `expo-video`.

- Sign-in is Quick Connect only; the server address is typed once.
- Seerr is found automatically (Streamyfin plugin config → manual address in Settings → Jellyfin host on :5055) and signed in without a password by approving a Seerr-initiated Quick Connect request with the app's own Jellyfin token.
- ASS/SSA subtitles are rendered by libass through [ass-media](https://github.com/peerless2012/libass-android), the same setup as the Fladder client. expo-video is patched (`patches/expo-video@58.0.13.patch`) to build its ExoPlayer and MKV extractor with it, and is built from source (`expo.autolinking.android.buildFromSource` in `package.json`) because SDK 58 otherwise links a prebuilt AAR that ignores the patch.
- Titles requested in Seerr but not yet in the library (awaiting approval, downloading, or unreleased) show up as *Snart tillgängligt* at the bottom of the home screen, with the premiere or next episode's air date when TMDB has one.
- The device profile (`src/lib/jellyfin/device-profile.ts`) is built from what the device reports through a local native module (`modules/mako-codecs`), which asks the same Media3 that plays the video: hardware video decoders with their max size, level, frame rate and 10-bit support, Dolby Vision profiles, audio decoders, bitstream passthrough on the current audio route (HDMI sinks, TV speakers, Fire TV/Xiaomi surround settings) and the display's HDR formats. Jellyfin then transcodes, tone-maps or strips Dolby Vision only where the device really can't cope. Without the module it falls back to a MediaTek-tuned profile. Settings shows what was detected.
- The bitrate limit is *Auto* by default: the connection to the server is measured once per app start with Jellyfin's bitrate test, and streams use 70 % of it (at most 120 Mbit/s). Settings offers fixed limits instead.
- When Seerr is connected, a series page shows when its next episode airs. Dates come from TMDB via Seerr's `nextEpisodeToAir`, so only one episode ahead.
- A series' episode list also shows, faded, every episode TMDB lists that the library lacks (Seerr's `tv/:id/season/:n`): its air date, *Kommer hämtas* when its season is in Sonarr, its download progress from Sonarr's queue, or *Saknas*. Seasons still to come or on their way get their own tabs.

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

- Pull requests run the typecheck and tests only (`.github/workflows/test.yml`).
- Every push to `main` builds a universal release APK (`armeabi-v7a`, `arm64-v8a` and `x86_64`, signed with the template debug key) and publishes it as the `dev` prerelease, replaced each time: [`mako-dev.apk`](https://github.com/alvesvaren/mako/releases/download/dev/mako-dev.apk) (`.github/workflows/android-apk.yml`).
- To build another branch, such as a PR's, run *Development build* by hand on it; the APK is then under the run's *Artifacts*.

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
