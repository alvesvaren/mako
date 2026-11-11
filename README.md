# Mako

A fast, minimal Jellyfin client for Android TV. Mako asks your TV what it can decode and direct-plays everything it can. It draws anime subtitles the way they were typeset, and you can request missing movies and episodes from Seerr without picking up your phone.

Built with Expo SDK 58 and react-native-tvos 0.88. Playback runs on Media3 through `expo-video`.

**[Download the latest build (`mako-dev.apk`)](https://github.com/alvesvaren/mako/releases/download/dev/mako-dev.apk)**

## Features

### Plays the file as it is, when the TV can

- Mako builds its device profile from what the TV reports, through the local native module `modules/mako-codecs`. The module asks the same Media3 that plays the video. It reads hardware decoders with their max size, level, frame rate and 10-bit support, plus Dolby Vision profiles, audio decoders, the display's HDR formats, and bitstream passthrough on the current audio route.
- Jellyfin transcodes, tone-maps or strips Dolby Vision only where the TV can't cope. **Settings** shows what Mako detected.
- Without the module, Mako falls back to a profile tuned for MediaTek TVs.
- The bitrate limit is **Auto** by default. Mako measures the connection to the server once per start and lets streams use 70 % of it, up to 120 Mbit/s. **Settings** also offers fixed limits.
- A badge in the control bar shows the method: direct play, direct stream, or transcoding. Open it to see the source and delivered streams, and the reasons the server gave for transcoding.

### A player that keeps up with the remote

- The details page preloads the stream, so playback starts the moment you press **Play**.
- Hold left or right to scrub, with trickplay thumbnails above the seek bar.
- When the TV's hardware decoder crashes during a seek, Mako reopens the stream at the same position.
- Mako resumes where you stopped, including a rewatch of something already marked played.
- Play at 0.75× to 2× from the speed button in the control bar. The pitch stays the same, and the next episode starts at 1× again.
- Progress goes back to Jellyfin. The Jellyfin dashboard and other clients can play, pause and seek on the TV.

### Subtitles and audio

- libass renders ASS and SSA subtitles through [ass-media](https://github.com/peerless2012/libass-android), the same setup as the Fladder client.
- Mako draws external SRT and WebVTT subtitles itself. The server never has to burn them in and transcode.
- Each series remembers your audio and subtitle choice. The next episode picks the track with the same language, and the same title when there are several.

### Intro and credit skipping

- Mako reads intro, recap, preview, ad and credit segments from the server or a plugin such as Intro Skipper.
- By default each segment shows a **Skip** button. An admin can hide segments or skip them automatically per type through the Streamyfin plugin.
- At the credits of an episode, the button reads **Next episode** and plays it.

### Seerr built in

- Mako finds Seerr on its own. It checks the address in **Settings** first, then the Streamyfin plugin's config, then port 5055 on the Jellyfin host.
- You never type a Seerr password. Mako starts a Quick Connect request in Seerr and approves it with its own Jellyfin session.
- Search covers the library and Seerr in one list. Request a movie, a whole series, or only the seasons you pick.
- A series' details page offers the seasons the library is missing.
- Requested titles continue at the end of each library grid in its default order. Each card shows its status, download progress and time left, or the premiere or next episode's air date. Press twice to withdraw a request.
- A series page shows when the next episode airs.
- The episode list also shows, faded, every episode TMDB lists that the library lacks. Each one shows its air date, **Will download** when Sonarr has its season, its download progress, or **Missing**. Seasons still to come or on their way get their own tabs.

### Browsing

- Home shows the focused title large at the top: its backdrop, logo or name, rating, year, runtime, genres, overview and time left. When focus settles on another card, the backdrop crossfades to it. The rows scroll below.
- Home has **Continue watching**, **Favorites**, and **Recently added** from every library in one row. Below that, each library gets a row of titles picked at random, unwatched ones first. The pick stays the same until the app restarts. Each movie and series library also has its own tab.
- **Continue watching** holds titles in progress and the next episode of each series under way, one card per series. OK carries on at once, and holding OK opens the title's page. The title with the newest activity comes first. A new episode of a series you had caught up on counts as activity on the day it arrives.
- A movie's page shows the collections it belongs to, such as *Part of The Lord of the Rings*, with the films in release order. Needs a Jellyfin server new enough to list an item's collections.
- Sort a library A–Z, by recently added or by release year, or show only unwatched titles. Mako remembers the choice per library.
- On a series, you pick the season and episode in place on the details page.
- Mark a title as watched or unwatched with a button. On an episode, hold OK.
- Add movies and series to favorites with the heart on their page.
- Cards show how far you got, or how many episodes are left in a series you have started.

### Several users on one TV

- Save several Jellyfin users and switch between them from **Settings**.
- Turn off **Remember selected profile**, and Mako asks who is watching each time it starts.
- Each user signs in as a device of their own, so the Jellyfin dashboard keeps their sessions apart.

### The rest

- Sign-in is Quick Connect only. Type the server address once, as `jellyfin.lan` or `10.0.0.5:8096`, and Mako finds the scheme and port. Enter the code in Jellyfin, or scan the QR code next to it. The QR code opens the server's Quick Connect page with the code filled in.
- When the network drops, screens pause instead of failing and refresh once it returns. An unreachable server, an expired session and an empty library each get their own screen.
- The UI is in English and Swedish, picked from the TV's language.

## What you need

- An Android TV device. The APK runs on `armeabi-v7a`, `arm64-v8a` and `x86_64`.
- A Jellyfin server with Quick Connect turned on.
- Optional: Seerr for requests and upcoming episodes, the Streamyfin plugin for Seerr discovery and skip settings, and Intro Skipper or another segment provider for skipping.

## Install

Every push to `main` publishes a release APK as the `dev` prerelease, replacing the previous one. To install, download [`mako-dev.apk`](https://github.com/alvesvaren/mako/releases/download/dev/mako-dev.apk) and sideload it with adb. The APK is signed with the template debug key.

## Develop

Mako uses pnpm. The build needs JDK 17 and the Android SDK on `PATH`, which `~/Android/env.sh` sets up.

```bash
source ~/Android/env.sh
pnpm install
pnpm prebuild                       # regenerates android/ for TV (EXPO_TV=1)
cd android && ./gradlew app:assembleDebug -PreactNativeArchitectures=armeabi-v7a
```

The test TV (TCL, Android TV 14) is 32-bit ARM, hence `armeabi-v7a`. Rebuild native code only after adding a package with native code. JS changes hot-reload.

Before you open a pull request, run the same checks as CI:

```bash
pnpm typecheck
```

```bash
pnpm lint
```

```bash
pnpm test
```

Lint runs ESLint with Expo's config and fails on warnings too.

### Run against a mock server

`scripts/mock-jellyfin/` is a fake Jellyfin server with a made-up library and watch history: movies, two collections, series under way, and home videos. Use it to try UI changes in an emulator without a real server or the TV.

```bash
pnpm mock-server
```

In the app, sign in with `10.0.2.2:8096` from the Android emulator, or the computer's LAN address from a device. Quick Connect approves itself after 4 seconds (`MOCK_APPROVE_MS`), or at once from `http://localhost:8096/mock/approve`. Every title plays the same video: the file in `MOCK_VIDEO`, or else a 10-minute test pattern that the server makes with ffmpeg on first use. Artwork is generated SVG.

### Preview in a browser

The web build is a layout preview against the mock server, for trying UI changes without an emulator. Run the mock server and Expo's web dev server side by side:

```bash
pnpm mock-server
pnpm web
```

Open `http://localhost:8081` in a window about 960×540, the TV's size in dp, and sign in with `localhost:8096`. The arrow keys move focus like the remote's D-pad, Enter presses and Escape goes back. `web/` stands in for two things the browser lacks: the TV focus APIs, and the secure store, which it keeps in `localStorage`. Videos do not play in the browser.

### Tests

The tests run on Vitest. Most of them are integration tests that run Mako's own queries, and whole screens, against the same mock Jellyfin server behind [MSW](https://mswjs.io). Only the network and Expo's native modules are faked:

- `test/jellyfin.ts` puts the mock server behind MSW, with a fresh library and a signed-in user for each test.
- `test/setup.ts` stubs the native modules, backed by state in `test/native.ts` (storage, language, network, route params).
- Screens render through react-native-web in jsdom. `test/react-native.ts` adds the TV APIs that react-native-web lacks. Rows are found by `role="heading"` and cards by name, the same semantics TalkBack reads.

Expo officially supports only Jest. Vitest works here because nothing under test needs a real native module.

### Test playback on a release build

Fast refresh remounts the player and can leave a stale ExoPlayer behind. Force-stop the app before you judge playback. To see real-world speed, install a release build. It is signed with the debug key and runs without Metro.

```bash
cd android && EXPO_TV=1 NODE_ENV=production ./gradlew app:assembleRelease -PreactNativeArchitectures=armeabi-v7a
```

```bash
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

### CI builds

- Pull requests run the typecheck, lint and tests only, in `.github/workflows/test.yml`.
- Every push to `main` runs `.github/workflows/android-apk.yml`. It builds a universal release APK and publishes it as the `dev` prerelease.
- To build another branch, such as a PR's, run **Development build** by hand on it. The APK is then under the run's **Artifacts**.

### expo-video is patched and built from source

`patches/expo-video@58.0.13.patch` builds the ExoPlayer and MKV extractor in `expo-video` with [ass-media](https://github.com/peerless2012/libass-android), so libass renders ASS subtitles. SDK 58 links a prebuilt AAR that ignores the patch, so `package.json` lists `expo-video` under `expo.autolinking.android.buildFromSource`. Keep both when you upgrade `expo-video`.

The patch touches five files in `expo-video/android`, and the `VideoSource` type in `src/VideoPlayer.types.ts` and its build:

| File | Change |
|---|---|
| `build.gradle` | Adds `io.github.peerless2012:ass-media` as an `api` dependency, and `ass-kt` and `media3-effect` for the subtitle effect. |
| `player/VideoPlayer.kt` | Creates an `AssHandler` and the `AssSubtitleEffect` that draws its subtitles, wraps the renderers factory in `AssRenderersFactory`, ties the handler to the player's lifetime, frees it on a background thread because that takes seconds, gives fontconfig a cache directory so that it does not scan the system fonts for every player, and passes it to the media source. |
| `AssSubtitleEffect.kt` | New. A Media3 video effect that renders libass subtitles ahead of playback and draws them into the video frames. It is only in the video's path for a source with ASS subtitles. `docs/PERFORMANCE_HISTORY.md` describes how. |
| `records/VideoSource.kt` | Adds `assSubtitles`, set by Mako when the stream has ASS or SSA subtitles in the container. `toMediaSource` takes the ASS parser factory and handler, both optional. |
| `utils/DataSourceUtils.kt` | With a handler, builds the media source factory with an MKV extractor that hands ASS headers, dialogue and embedded fonts to libass, and with the ASS subtitle parser. Without one it behaves as upstream. |

ass-kt 0.5.1 ships a `libass.so` compiled without optimisation, which makes heavy typesetting about four times slower. `modules/mako-libass` holds our own build of the same sources for 32- and 64-bit ARM, made by `scripts/build-libass.sh`, and `packagingOptions.pickFirst` in `app.json` lets the app package it in place of the AAR's. Rebuild it when the ass-media version in the patch changes, and remove the module once upstream ships an optimised library.

Every argument it adds is optional, so expo-video's own callers keep compiling. Expect conflicts only where upstream changes these same functions.

To carry the patch to a new `expo-video` version:

1. `npx expo install expo-video`, then `pnpm patch expo-video@<new version>`. pnpm prints a folder to edit.
2. Apply the old patch there: `patch -p1 -d <folder> < patches/expo-video@<old version>.patch`. Fix any rejected hunks by hand.
3. `pnpm patch-commit <folder>`. pnpm writes the new patch file and adds it to `patchedDependencies` in `pnpm-workspace.yaml`. Remove the old version's entry there and delete its patch file, or pnpm fails on a patch for a version that is no longer installed.
4. Commit the lockfile written by pnpm 11. pnpm 10 rejects its patch hashes, and CI installs with `--frozen-lockfile`.
5. Build an APK and play a styled ASS file, such as an anime episode in MKV with embedded fonts. Check that signs keep their position and font, and that subtitles still render after a seek and after switching tracks.

### Run adb in the foreground under WSL

The adb daemon hangs under WSL mirrored networking. Run the server in the foreground without mDNS:

```bash
ADB_MDNS=0 adb nodaemon server &
adb connect 192.168.1.160:5555
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:8081 tcp:8081
pnpm start --localhost
adb shell am start -a android.intent.action.VIEW -d "exp+mako://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081" se.alve.mako
```

## License

[MIT](LICENSE)
