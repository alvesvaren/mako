#!/usr/bin/env python3
"""Black-box performance benchmark for Android TV Jellyfin clients, run on a real TV over adb.

Measures any app without instrumenting it, so Mako and other clients can be compared on equal terms:

- `screenrecord` embeds each frame's CLOCK_MONOTONIC timestamp in the mp4 (Winscope metadata).
- The key press is timestamped on the device right before it is injected.
- Frames are then diffed: `first` is the first visible reaction to the press, and `complete` is when
  the screen stops differing from its final state (images loaded, crossfades finished).
- Scrolling is measured separately, without recording, from `dumpsys gfxinfo`.

Usage: tv_bench.py --quick [--apps mako]                 is scrolling better or worse? (about a minute per app)
       tv_bench.py [--apps mako,wholphin] [--scenarios a,b] [--runs N] [--out results.json]
See docs/PERFORMANCE_HISTORY.md for how the numbers are used.
"""

import argparse
import json
import re
import shutil
import statistics
import struct
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

ADB = shutil.which("adb") or str(Path.home() / "Android/Sdk/platform-tools/adb")
SERIAL = "192.168.1.160:5555"
REMOTE_MP4 = "/data/local/tmp/mako-bench.mp4"
REMOTE_MONKEY = "/data/local/tmp/mako-bench.monkey"

RECORD_SIZE = "1280x720"
RECORD_BITRATE = "6000000"
# Decoded size frames are compared at.
ANALYSIS_W, ANALYSIS_H = 320, 180
# A pixel counts as changed past this difference of 255.
PIXEL_DELTA = 14
# Share of pixels changed: the least that counts as a reaction, and the most still counted as finished.
REACTION_SHARE = 0.0015
SETTLED_SHARE = 0.004
# The top right corner holds a clock in some apps; it must not count as a change.
MASK_RIGHT, MASK_TOP = 0.86, 0.1

# (package, activity)
APPS = {
    "mako": ("se.alve.mako", ".MainActivity"),
    "wholphin": ("com.github.damontecres.wholphin", ".MainActivity"),
}

D, U, L, R, OK, BACK = "DPAD_DOWN", "DPAD_UP", "DPAD_LEFT", "DPAD_RIGHT", "DPAD_CENTER", "BACK"
COLD = "cold"


@dataclass
class Path_:
    """How one app reaches a scenario: keys pressed after a cold launch, then the measured key."""

    setup: list[str]
    trigger: str
    # Keys that restore the state before the trigger, for repeat runs. None launches cold each run.
    back: list[str] | None = None
    # Run after `setup`, on the device, before the measurement.
    settle: float = 2.0


@dataclass
class Scenario:
    name: str
    duration: float
    paths: dict[str, Path_]
    runs: int = 4


def home_to_serier(app: str) -> list[str]:
    return [U, R, R] if app == "mako" else [L, D, D, D, D]


# Series grid position: Mako's Down from the tab lands on the third card, Wholphin's grid starts on the first.
SCENARIOS: list[Scenario] = [
    Scenario("cold_start", 14, {"mako": Path_([], COLD), "wholphin": Path_([], COLD)}, runs=5),
    Scenario(
        "home_focus_right",
        4,
        {
            "mako": Path_([], R, back=[L], settle=2.5),
            "wholphin": Path_([], R, back=[L], settle=2.5),
        },
        runs=6,
    ),
    Scenario(
        "home_focus_down",
        4.5,
        {
            "mako": Path_([], D, back=[U], settle=2.5),
            "wholphin": Path_([], D, back=[U], settle=2.5),
        },
        runs=6,
    ),
    Scenario(
        "open_library_landing",
        5,
        {
            "mako": Path_(home_to_serier("mako"), OK, back=[L, L, OK, R, R], settle=3),
            "wholphin": Path_(home_to_serier("wholphin"), OK, back=None, settle=3),
        },
    ),
    Scenario(
        "open_library_grid",
        5,
        {
            "wholphin": Path_(home_to_serier("wholphin") + [OK, "sleep2.5", U, R], OK, back=None, settle=3),
            # Mako's library tab is the grid, same as open_library_landing.
            "mako": Path_(home_to_serier("mako"), OK, back=[L, L, OK, R, R], settle=3),
        },
    ),
    Scenario(
        "open_series_details",
        6,
        {
            "mako": Path_(home_to_serier("mako") + [OK, "sleep2.5", D, R, R, R, R], OK, back=[BACK], settle=3),
            "wholphin": Path_(home_to_serier("wholphin") + [OK, "sleep2.5", U, R, OK, "sleep2.5", D], OK, back=[BACK], settle=3),
        },
    ),
    Scenario(
        "open_movie_details",
        6,
        {
            "mako": Path_([U, R, OK, "sleep2.5", D], OK, back=[BACK], settle=3),
            "wholphin": Path_([L, D, D, D, OK, "sleep2.5", U, R, OK, "sleep2.5"], OK, back=[BACK], settle=3),
        },
    ),
    Scenario(
        "open_search",
        4,
        {
            "mako": Path_([U, R, R, R], OK, back=[BACK], settle=2.5),
            # Cold each run: going back leaves focus where Up lands on the profile button, which signs out.
            "wholphin": Path_([L, U], OK, back=None, settle=2.5),
        },
    ),
    Scenario(
        "open_settings",
        4,
        {
            "mako": Path_([U, R, R, R, R], OK, back=[BACK], settle=2.5),
            "wholphin": Path_([L, D, D, D, D, D], OK, back=None, settle=2.5),
        },
    ),
]

# Held keys, to measure scrolling. Each is a setup from a cold launch, then a keycode held for ms.
KEYCODES = {R: 22, L: 21, D: 20, U: 19}
HOLD_TESTS: list[tuple[str, dict[str, list[str]], list[tuple[str, int]]]] = [
    ("scroll_home_rows", {"mako": [], "wholphin": []}, [(D, 2500), (U, 2500)] * 2),
    ("scroll_home_row_cards", {"mako": [D], "wholphin": [D]}, [(R, 2500), (L, 2500)] * 2),
    # Short holds in both directions, so the row keeps moving instead of resting at its end.
    ("scroll_cards_alternating", {"mako": [D], "wholphin": [D]}, [(R, 800), (L, 800)] * 5),
]


QUICK_HOLDS = ("scroll_cards_alternating", "scroll_home_rows")
QUICK_REPS = 3


def adb(*args: str, timeout: float = 60, check: bool = True) -> str:
    done = subprocess.run([ADB, "-s", SERIAL, *args], capture_output=True, text=True, timeout=timeout, check=False)
    if check and done.returncode:
        raise RuntimeError(f"adb {' '.join(args)}: {done.stderr or done.stdout}")
    return done.stdout


def sh(script: str, timeout: float = 60) -> str:
    return adb("shell", script, timeout=timeout)


def wake() -> None:
    if "mWakefulness=Awake" not in sh("dumpsys power | grep mWakefulness= | head -1"):
        sh("input keyevent KEYCODE_WAKEUP; sleep 3")


def press_all(keys: list[str], gap: float = 0.5) -> None:
    script = "; ".join(f"sleep {key[5:]}" if key.startswith("sleep") else f"input keyevent {key}; sleep {gap}" for key in keys)
    if script:
        sh(script, timeout=60)


def foreground() -> str:
    match = re.search(r"mCurrentFocus=Window\{\S+ \S+ (\S+?)[/}]", sh("dumpsys window | grep mCurrentFocus= | head -1"))
    return match.group(1) if match else ""


def launch(app: str, wait: float) -> None:
    package, activity = APPS[app]
    for other in {package for package, _ in APPS.values()}:
        sh(f"am force-stop {other}")
    wake()
    sh(f"am start -n {package}/{activity} >/dev/null; sleep {wait}", timeout=60)
    if foreground() != package:
        sh(f"am start -n {package}/{activity} >/dev/null; sleep {wait}", timeout=60)
    if foreground() != package:
        raise RuntimeError(f"{app} is not in the foreground, {foreground()} is")


def clock_offset() -> float:
    """Seconds to add to /proc/uptime to get CLOCK_MONOTONIC, which the frame timestamps use."""
    sh("logcat -c")
    out = sh("for i in 1 2 3 4 5 6 7 8; do read a _ </proc/uptime; log -t MAKOBENCH $a; read b _ </proc/uptime; done; logcat -d -v monotonic -s MAKOBENCH")
    offsets = []
    for line in out.splitlines():
        match = re.match(r"\s*(\d+\.\d+)\s.*MAKOBENCH:\s*(\d+\.\d+)", line)
        if match:
            offsets.append(float(match.group(1)) - float(match.group(2)) - 0.02)
    return statistics.median(offsets) if offsets else 0.0


def frame_times_ns(path: Path) -> list[int]:
    data = path.read_bytes()
    at = data.find(b"#VV1NSC0PET1ME2#")
    if at < 0:
        raise RuntimeError("no frame timestamps in the recording")
    at += 16 + 4 + 8  # magic, version, realtime offset
    count = struct.unpack("<I", data[at : at + 4])[0]
    return list(struct.unpack(f"<{count}Q", data[at + 4 : at + 4 + 8 * count]))


def decode_gray(path: Path) -> np.ndarray:
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-fps_mode", "passthrough", "-vf", f"scale={ANALYSIS_W}:{ANALYSIS_H}", "-pix_fmt", "gray", "-f", "rawvideo", "-"],
        capture_output=True,
        check=True,
    ).stdout
    frames = np.frombuffer(raw, dtype=np.uint8).reshape(-1, ANALYSIS_H, ANALYSIS_W).astype(np.int16)
    # The corner with the clock counts as unchanged.
    frames[:, : int(ANALYSIS_H * MASK_TOP), int(ANALYSIS_W * MASK_RIGHT) :] = 0
    return frames


def changed_share(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.mean(np.abs(a - b) > PIXEL_DELTA))


def analyse(path: Path, press_ns: int, duration: float, thumbs: Path | None) -> dict:
    times = frame_times_ns(path)
    frames = decode_gray(path)
    n = min(len(times), len(frames))
    if n < 2:
        return {"error": "too few frames"}
    times, frames = np.array(times[:n], dtype=np.int64), frames[:n]
    after = np.nonzero(times > press_ns)[0]
    if len(after) == 0:
        return {"error": "no frames after the press"}
    first_after = int(after[0])
    pre = max(0, first_after - 1)
    final = frames[-1]
    first_ms = None
    for i in after:
        if changed_share(frames[i], frames[pre]) > REACTION_SHARE:
            first_ms = (times[i] - press_ns) / 1e6
            break
    last_diff = -1
    for i in after:
        if changed_share(frames[i], final) > SETTLED_SHARE:
            last_diff = int(i)
    done = min(last_diff + 1, n - 1) if last_diff >= 0 else first_after
    complete_ms = (times[done] - press_ns) / 1e6 if last_diff >= 0 else first_ms
    # Frames are only written when something changes, so a late last frame means it never came to rest.
    unsettled = bool((times[-1] - press_ns) / 1e6 > duration * 1000 - 300)
    if thumbs:
        grabs = [("pre", pre), ("final", n - 1)]
        filters = ";".join(f"[0]select=eq(n\\,{idx}),scale=480:-1[o{name}]" for name, idx in grabs)
        args = ["ffmpeg", "-v", "error", "-y", "-i", str(path), "-fps_mode", "passthrough", "-filter_complex", filters]
        for name, _ in grabs:
            args += ["-map", f"[o{name}]", "-frames:v", "1", f"{thumbs}_{name}.png"]
        subprocess.run(args, check=False)
    return {"first_ms": first_ms and round(first_ms), "complete_ms": complete_ms and round(complete_ms), "frames": n, "unsettled": unsettled}


def measure(trigger_sh: str, duration: float, offset: float, work: Path, thumbs: Path | None) -> dict:
    wake()
    script = f"""
screenrecord --size {RECORD_SIZE} --bit-rate {RECORD_BITRATE} --time-limit 30 {REMOTE_MP4} &
SR=$!
sleep 1.2
read u _ </proc/uptime
echo PRESS $u
{trigger_sh}
sleep {duration}
kill -INT $SR
wait $SR 2>/dev/null
"""
    out = sh(script, timeout=duration + 30)
    match = re.search(r"PRESS (\d+\.\d+)", out)
    if not match:
        return {"error": f"no press time in {out!r}"}
    press_ns = int((float(match.group(1)) + offset) * 1e9)
    local = work / "run.mp4"
    adb("pull", REMOTE_MP4, str(local))
    result = analyse(local, press_ns, duration, thumbs)
    displayed = re.search(r"TotalTime: (\d+)", out)
    if displayed:
        result["displayed_ms"] = int(displayed.group(1))
    return result


def run_scenario(scenario: Scenario, app: str, runs: int, offset: float, work: Path, thumbs_dir: Path) -> list[dict]:
    path = scenario.paths[app]
    package, activity = APPS[app]
    results: list[dict] = []
    fresh = True
    for run in range(runs):
        cold = path.trigger == COLD
        if cold:
            for other in {package_ for package_, _ in APPS.values()}:
                sh(f"am force-stop {other}")
            time.sleep(1)
            trigger = f"am start -W -n {package}/{activity}"
        else:
            if fresh or path.back is None:
                launch(app, 7)
                press_all(path.setup)
                time.sleep(path.settle)
                fresh = False
            else:
                press_all(path.back)
                time.sleep(path.settle)
            # Keys pressed blind in another app or screen can change its settings, so stop instead.
            if foreground() != package:
                raise RuntimeError(f"{app} left the foreground before {scenario.name} run {run}: {foreground()}")
            trigger = f"input keyevent {path.trigger}"
        thumbs = thumbs_dir / f"{scenario.name}.{app}.{run}" if run in (0, 1) else None
        result = measure(trigger, scenario.duration, offset, work, thumbs)
        result["run"] = run
        results.append(result)
        print(f"  {scenario.name:24} {app:9} #{run}: {result}", flush=True)
    return results


def memory(app: str) -> dict:
    package = APPS[app][0]
    pss = 0
    out = sh(f"dumpsys meminfo {package} | grep -E 'TOTAL PSS|TOTAL  ' | head -2")
    match = re.search(r"TOTAL PSS:\s*(\d+)", out) or re.search(r"TOTAL\s+(\d+)", out)
    if match:
        pss = int(match.group(1))
    return {"pss_mb": round(pss / 1024, 1)}


def gfx_stats(package: str) -> dict:
    out = sh(f"dumpsys gfxinfo {package}")
    stats: dict[str, float] = {}
    for key, pattern in {
        "frames": r"Total frames rendered: (\d+)",
        "janky_pct": r"Janky frames: \d+ \(([\d.]+)%\)",
        "p50_ms": r"50th percentile: (\d+)ms",
        "p90_ms": r"90th percentile: (\d+)ms",
        "p95_ms": r"95th percentile: (\d+)ms",
        "p99_ms": r"99th percentile: (\d+)ms",
    }.items():
        match = re.search(pattern, out)
        stats[key] = float(match.group(1)) if match else -1
    return stats


def thread_cpu_ms(package: str) -> dict[str, float]:
    """CPU time so far of the threads that decide smoothness, from /proc. Works on any app."""
    out = sh(f"pid=$(pidof {package}); echo PID $pid; for t in /proc/$pid/task/*/stat; do cat $t; done")
    pid = re.search(r"PID (\d+)", out)
    totals = {"ui_ms": 0.0, "js_ms": 0.0, "render_ms": 0.0}
    for line in out.splitlines():
        match = re.match(r"(\d+) \((.*)\) (.*)", line)
        if not match or not pid:
            continue
        tid, name, rest = match.groups()
        fields = rest.split()
        ms = (int(fields[11]) + int(fields[12])) * 10.0  # utime + stime, in 10 ms ticks
        key = "ui_ms" if tid == pid.group(1) else "render_ms" if name == "RenderThread" else "js_ms" if name == "mqt_v_js" else None
        if key:
            totals[key] += ms
    return totals


def hold_script(holds: list[tuple[str, int]]) -> str:
    lines = ["type = raw events", "count = 1", "speed = 1.0", "start data >>", ""]
    for key, ms in holds:
        code = KEYCODES[key]
        repeats = max(1, ms // 50)
        for repeat in range(repeats):
            lines += [f"DispatchKey(0,0,0,{code},{repeat},0,0,0)", "UserWait(50)"]
        lines += [f"DispatchKey(0,0,1,{code},0,0,0,0)", "UserWait(400)"]
    return "\n".join(lines) + "\n"


def median_stats(runs: list[dict]) -> dict:
    return {**{key: statistics.median(run[key] for run in runs) for key in runs[0]}, "runs": len(runs)}


def run_holds(apps: list[str], work: Path, names: tuple[str, ...] | None = None, reps: int = 1) -> dict:
    results: dict[str, dict] = {}
    for name, setups, holds in HOLD_TESTS:
        if names and name not in names:
            continue
        script = work / "hold.monkey"
        script.write_text(hold_script(holds))
        adb("push", str(script), REMOTE_MONKEY)
        for app in apps:
            launch(app, 7)
            press_all(setups[app])
            time.sleep(2)
            package = APPS[app][0]
            runs = []
            for _ in range(reps):
                sh(f"dumpsys gfxinfo {package} reset >/dev/null")
                before = thread_cpu_ms(package)
                sh(f"monkey -f {REMOTE_MONKEY} 1 >/dev/null 2>&1", timeout=120)
                after = thread_cpu_ms(package)
                time.sleep(1)
                runs.append({**gfx_stats(package), **{key: after[key] - before[key] for key in after}})
            stats = median_stats(runs)
            results.setdefault(name, {})[app] = stats
            print(f"  {name:24} {app:9} {stats}", flush=True)
    return results


def summarise(results: dict) -> None:
    print("\nSummary (median ms; first reaction / visually complete)")
    for scenario, by_app in results["scenarios"].items():
        for app, runs in by_app.items():
            good = [run for run in runs if "error" not in run and run.get("complete_ms") is not None]
            first = [run["first_ms"] for run in good if run.get("first_ms") is not None]
            complete = [run["complete_ms"] for run in good]
            if good:
                print(f"{scenario:24} {app:9} first {statistics.median(first):6.0f}  complete {statistics.median(complete):6.0f}  (n={len(good)}, range {min(complete)}–{max(complete)})")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apps", default="mako,wholphin")
    parser.add_argument("--scenarios", default="")
    parser.add_argument("--runs", type=int, default=0, help="Overrides each scenario's run count")
    parser.add_argument("--holds", action=argparse.BooleanOptionalAction, default=True)
    parser.add_argument("--quick", action="store_true", help="Only the main scroll tests, about a minute per app: is it better or worse?")
    parser.add_argument("--thumbs", default="")
    parser.add_argument("--out", default="")
    parser.add_argument("--label", default="")
    args = parser.parse_args()

    apps = [app for app in args.apps.split(",") if app]
    wanted = {name for name in args.scenarios.split(",") if name}
    work = Path(tempfile.mkdtemp(prefix="mako-bench-"))
    thumbs_dir = Path(args.thumbs) if args.thumbs else work / "thumbs"
    thumbs_dir.mkdir(parents=True, exist_ok=True)

    if args.quick:
        results = {"label": args.label, "time": time.strftime("%F %T"), "scroll": run_holds(apps, work, QUICK_HOLDS, QUICK_REPS)}
        if args.out:
            Path(args.out).parent.mkdir(parents=True, exist_ok=True)
            Path(args.out).write_text(json.dumps(results, indent=2))
        shutil.rmtree(work, ignore_errors=True)
        return

    wake()
    offset = clock_offset()
    print(f"uptime→monotonic offset: {offset * 1000:.0f} ms", flush=True)
    results: dict = {"label": args.label, "time": time.strftime("%F %T"), "offset_s": offset, "scenarios": {}, "memory": {}, "scroll": {}}
    for scenario in SCENARIOS:
        if wanted and scenario.name not in wanted:
            continue
        for app in apps:
            if app in scenario.paths:
                results["scenarios"].setdefault(scenario.name, {})[app] = run_scenario(scenario, app, args.runs or scenario.runs, offset, work, thumbs_dir)
    if not wanted or "memory" in wanted:
        for app in apps:
            launch(app, 12)
            results["memory"][app] = memory(app)
            print(f"  memory {app}: {results['memory'][app]}", flush=True)
    if args.holds and (not wanted or "scroll" in wanted):
        results["scroll"] = run_holds(apps, work)
    summarise(results)
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(results, indent=2))
        print(f"wrote {args.out}")
    shutil.rmtree(work, ignore_errors=True)
    sys.stdout.flush()


if __name__ == "__main__":
    main()
