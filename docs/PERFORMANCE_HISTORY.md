# Performance history

Measurements of Mako on a real TV, compared with [Wholphin](https://github.com/damontecres/Wholphin). Smoothness comes first: the main question is how evenly frames reach the screen while something moves.

Test device: TCL Smart TV Pro, Android TV 14, MediaTek MT5896, 32-bit armeabi-v7a, 2.4 GB RAM, 60 Hz. The UI renders at 1920×1080 and the server is reached over Tailscale. Wholphin is version 1.0.9.

## How to measure

Run it from the repo root, with the TV connected over adb and left untouched.

```bash
python3 scripts/bench/tv_bench.py --quick --apps mako
```

`--quick` answers "did scrolling get better or worse?" in about a minute per app, from `dumpsys gfxinfo` and each thread's CPU time. Compare two builds in the same session, because results drift between days. Differences of a percentage point or two in janky frames are noise; CPU time is the steadier signal.

```bash
python3 scripts/bench/tv_bench.py --out results.json
```

The full run takes about 25 minutes. It also times opening each screen, by recording the screen and comparing frames.

### Which number means what

| Number | Source | What it says |
|---|---|---|
| Time between frames | Perfetto FrameTimeline | What the eye sees. 16.7 ms is a perfect 60 fps. **The main smoothness number.** |
| Janky % | `gfxinfo` | Share of frames that missed their deadline. Good for comparing builds. |
| p50/p90 frame time | `gfxinfo` | How long a frame takes to produce, including time queued. Above 16.7 ms does not mean below 60 fps. |
| Visually complete | Screen recording | Includes our own animations, such as the 200 ms focus rest and 400 ms crossfade. Not a smoothness number. |

The held-key tests send key repeats every 50 ms. Home's rows are short, so in the simpler tests focus soon reaches the end of the list and stops; `scroll_cards_alternating` keeps it moving. Gaps above 60 ms between frames are treated as pauses in the test, not as stutter.

## 2026-11-09: baseline

Commit `ab0abe9`, release build.

### Scrolling

Time between frames while moving, from one Perfetto trace of `scroll_cards_alternating` per app:

| | Mako | Wholphin |
|---|---:|---:|
| p50 | 16.7 ms | 40.6 ms |
| p90 | 20.8 ms | 42.7 ms |
| p99 | 45.8 ms | 42.8 ms |
| Frames over 20 ms | 10.9 % | 99.7 % |

`gfxinfo`, clean builds without tracing. Mako is the median of 3 runs; Wholphin is 1 run:

| Test | Mako janky | Mako p50 / p90 | Wholphin janky | Wholphin p50 / p90 |
|---|---:|---:|---:|---:|
| `scroll_cards_alternating` | 8.8 % | 29 / 30 ms | 85.6 % | 97 / 125 ms |
| `scroll_home_rows` | 6.9 % | 26 / 27 ms | 69.1 % | 73 / 85 ms |

Where Mako's time goes during that scroll:

- The JS thread is idle 92.5 % of the time.
- RenderThread takes 12.5 ms per frame at the median and reaches 16.7 ms at p90. Part of that is waiting, and this TV reports no usable GPU timings to separate the two.
- About 11 % of frames miss a vsync. They cluster in two places: when a movement starts, from JS work, and when focus comes to rest, from the hero backdrop's texture upload (about 8 ms for 1920×1080) and crossfade.

Wholphin spends over 14 ms on the UI thread on nearly every frame, and about 20 ms handing each frame over (`queueBuffer`).

### Opening screens

Median ms until visually complete, 4–6 runs. Secondary to smoothness; see the table above for what this includes.

| Screen | Mako | Wholphin |
|---|---:|---:|
| Cold start to home | 3837 | 3792 |
| Move focus right on home | 858 | 1482 |
| Move focus down on home | 852 | 433 |
| Series library | 436 | 2362 (its Recommended page) |
| Library grid | 428 | 854 |
| Series details | 605 | 1629 |
| Movie details | 488 | 1752 |
| Search | 366 (blinking caret, so approximate) | 615 |
| Settings | 482 | 646 |

The first visible reaction to a key press on home takes 137–194 ms in Mako and 119–124 ms in Wholphin.

### Memory

PSS in MB, after a short scroll on home. The GPU cache is reported separately by `gfxinfo`.

| | Mako | Wholphin |
|---|---:|---:|
| Java heap | 55.7 | 13.8 |
| Native heap | 50.0 | 92.8 |
| Code | 32.9 | 29.6 |
| **Total PSS** | **175.1** | **151.7** |
| GPU cache (purgeable) | 29.6 (16.2) | 85.6 (78.4) |

Mako is the build with change 1 below. At rest, 12 s after launch, total PSS is about 152 MB for Mako and 100 MB for Wholphin.

The TV has no separate video memory. With Mako running it had 614 MB available and about 690 MB of its 917 MB swap in use.

## Changes

### 1. Moving focus no longer re-renders home (kept)

The focus rest state moved out of `HomeRows` into a small store (`src/hooks/resting-focus.ts`), so only the hero and the warm-up subscribe to it.

| | Before | After |
|---|---:|---:|
| JS work when a movement starts | 28–45 ms | 16–20 ms |
| JS thread CPU during the trace | 1190 ms | 819 ms |
| Frames over 20 ms (Perfetto, one trace) | 10.9 % | 9.0 % |
| Janky, `scroll_cards_alternating` (`gfxinfo`, clean builds) | 8.8 % | 6.2 % |
| Janky, `scroll_home_rows` (`gfxinfo`, clean builds) | 6.9 % | 8.1 % |

The JS work is clearly lower. The effect on frame statistics is within noise.

### 2. Hardware layer on the home backdrop (rejected)

`renderToHardwareTextureAndroid` on `HeroBackdrop` made scrolling worse, measured on a profiling build: janky frames went from 6.8 % to 12.6 % and p90 frame time from 34 to 48 ms. A crossfade made the layer redraw on every frame; change 6 solves that.

### 3. Plain `ScrollView` for home's short rows (kept)

All rows on home but Favorites have a limit on their length, and a windowed `FlatList` mounted all their cards anyway. Clean builds, median of 3 runs:

| | Before | After |
|---|---:|---:|
| JS CPU, `scroll_cards_alternating` | 650 ms | 610 ms |
| JS CPU, `scroll_home_rows` | 500 ms | 470 ms |
| Janky, `scroll_cards_alternating` | 6.1 % | 5.3 % |
| Janky, `scroll_home_rows` | 7.1 % | 5.9 % |

Small but in the same direction in both tests. A later run of the same build gave 5.8 % and 5.9 % janky.

### 4. Rounding the card image instead of clipping the card (rejected)

No measurable gain: RenderThread CPU went from 1860 to 1840 ms and janky frames stayed within noise.

### 5. One scrim image on home instead of two (kept)

The GPU blends one full-screen layer less each frame, and the screen looks the same (PSNR 63 dB between screenshots). Median frame time went from 26 to 24 ms in `scroll_home_rows` and from 30 to 28 ms in `scroll_cards_alternating`. RenderThread CPU did not change, since the saving is in GPU fill.

### 6. Crossfading flattened layers on home's backdrop (kept)

Each backdrop and its scrim are flattened into one GPU texture, and a crossfade only changes the opacity of finished layers on the native side. This is change 2 done right: the layer there had to be redrawn on every frame of the crossfade. Screenshots are identical (PSNR 109 dB). Median of 3 runs:

| | Before | After |
|---|---:|---:|
| `scroll_cards_alternating`, frame time p50 / p90 | 28 / 34 ms | 13 / 14 ms |
| `scroll_cards_alternating`, janky | 5.5 % | 4.0 % |
| `scroll_home_rows`, frame time p50 / p90 | 24 / 25 ms | 20 / 21 ms |
| `scroll_home_rows`, janky | 5.9–6.9 % | 4.0 % |

The three layers stay mounted and only get new images, so a crossfade starts without creating views. A title reached mid-fade fades in on top of the unfinished one, which stays until it is covered. Measured over 10 focus moves timed to land inside a fade, the largest one-frame fall in the backdrop's brightness went from 42.6 to 0.0. There is no longer a visible jump.

| After both, `scroll_cards_alternating` | |
|---|---:|
| Frame time p50 / p90 / p99 | 23 / 24 / 32 ms |
| Janky | 4.0 % |

Reusing the layers raised this test's p50 from 13 ms to 23 ms compared with mounting a fresh layer each time, while its p99 fell from 38 to 32 ms. Why the median rose is not known.

### 7. The facts line on home is one text (kept)

`ItemMeta` was one text view per fact and per separator, keyed by content, so every new title created fresh views at about 3 ms each on the UI thread. It is now a single text with the same spacing. The largest mount batch when focus comes to rest went from 42 to 20 ms, and the UI thread's CPU in the alternating test from 1590 to 1460 ms.

### 8. Starting playback (kept)

Timed from the press on the TV with temporary log lines, one or two runs each, so read these as sizes and not as exact values.

Three changes:

- The timeline takes the length from the library until the stream has opened.
- A player that is already buffered starts when its first picture is up. Started earlier, its sound and clock ran ahead while the video had no surface yet, and the picture had to catch up.
- `AssHandler.release()` runs on a background thread (in the `expo-video` patch). It frees the embedded fonts and takes seconds, and on the main thread it froze the app and held back the next player. It happened whenever a preloaded player for a file with ASS subtitles was dropped, such as when focus moved to another card.

| | Before | After |
|---|---:|---:|
| Preloaded, press to first picture | 1036–1141 ms | 739–846 ms |
| Preloaded, sound starts relative to the picture | 870 ms before | 30–60 ms after |
| Pressed while preloading, press to known length | 2044 ms | 68 ms |
| Pressed while preloading, press to first picture | 4042 ms | 2139 ms |
| Main thread frozen when dropping a player with ASS | 1350 ms | under 100 ms |

The rows pressed while preloading are one run each, of a 26 Mbit/s MP4 opened right after dropping a file with ASS subtitles. Files without ASS were never affected by the freeze: dropping one takes about 110 ms.

### 9. Starting without a preload (kept)

What a start consists of, for a 26 Mbit/s title and no preload, in the order it happens: negotiating the stream 150–250 ms, opening the connection 100–190 ms, reading the container's index 0.7 s for MKV (610 kB of Cues) and 1.2 s for MP4 (3 MB `moov`), video decoder and audio output about 0.65 s.

Two changes:

- libass made fontconfig scan every system font for each player that opened a file with ASS subtitles, which 88 of the 137 titles have. Fontconfig now gets a cache directory (in the `expo-video` patch). The scan took about 2.1 s and now takes about 30 ms.
- Focus resting on a card in Continue watching also negotiates the streams of the cards beside it, so moving there and pressing skips that step.

| A title with ASS and 3 fonts, no preload | Before | After |
|---|---:|---:|
| First playback in the process, screen to playing | 5.2 s | 2.9 s |
| Later playback in the same process | 3.8 s | 1.8 s |

One or two runs each. The first playback after the cache was created took 3.5 s.

Tested and rejected:

- **Two preloaded players at once.** The TV lists 16 HEVC decoder instances, but the second player waited for its decoder until the first was released, over 5 s. Starting it took 3.2 s, slower than without a preload. Memory was no obstacle: about 9 MB more.

What remains the largest cost is a file's embedded fonts. They sit first in the file and have to be read before anything else: one episode of Oshi no Ko has 56 MB in 33 fonts, which takes 6.4 s of a 10.7 s start at about 9 MB/s.

### 10. Leaving home without redrawing the backdrops in software (kept)

Change 6 caused this. While a screen transition runs, react-native-screens makes the whole screen a hardware layer, and a hardware layer inside it is drawn in software. All three backdrop layers then cost 175–200 ms each in the first frame after leaving home. Empty layers no longer have a hardware layer, and the others have none while a transition runs.

| Opening a series from home (Perfetto, one trace) | Before | After |
|---|---:|---:|
| Software layers drawn | 3 (202, 175, 176 ms) | 0 |
| Longest main-thread frame | 626 ms | 127 ms |

## What the frame time is made of

The GPU is a Mali-G52. Both Mako and Wholphin redraw all of the 1920×1080 surface on every frame, even when only one row moves, and the display hardware composes the result, not the GPU.

Temporary builds of home before change 6, `scroll_home_rows`, median of 3 runs:

| Build | Frame time p50 |
|---|---:|
| Neither backdrop nor scrim | 14 ms |
| Backdrop only | 20 ms |
| Scrim only | 21 ms |
| Both | 24 ms |

Each full-screen layer costs several milliseconds whatever its contents. What matters is how many times the screen's pixels are drawn over each other:

- A backdrop of 1280×720 or 960×540 px instead of 1920×1080 made no difference.
- Neither did removing the redundant full-screen background fills.
- Removing `fadingEdgeLength` saves 18 % of RenderThread's CPU time, but janky frames barely change.

CPU per frame on RenderThread is the same with and without the backdrop, 4.6 and 4.8 ms. The cost is on the GPU. In `scroll_cards_alternating`, about 250 of the 398 frames are crossfades rather than scrolling, so read that test's janky percentage with that in mind.

## Not measured yet

- Other clients. The official Jellyfin client, Fladder and Streamyfin are also on the TV.
- Scrolling the library grid (the library has 7 series, too few to scroll), the episode list, and playback start.

## Ideas, untested

- Removing the fading edge on home's rows, which changes how it looks.
- Hardware bitmaps for images, or a smaller hero backdrop, to shorten the texture upload.
- Preloading the backdrops of neighbouring cards when focus rests.
- Find out what fills Mako's Java heap, four times the size of Wholphin's.
- The first player in a process stalls the main thread for about 700 ms, and costs about 1.2 s of start time without preloading. A second cold start in the same process takes 1.9 s instead of 3.1 s.
- Preloading the next episode before the current one ends. Moving to it now always starts cold.
- Skipping a file's embedded fonts with a seek and fetching them from Jellyfin's attachments API instead, in the background and cached by font, so that the episodes of a season share them.
- Preloading without a video decoder, for more than one title at a time.
- Details page rendered at once from the card's data, a disk cache for home, and `inlineRequires` for cold start.
