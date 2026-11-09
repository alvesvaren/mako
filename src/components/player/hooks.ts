import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEventListener } from 'expo';
import type { AudioTrack, PlayerError, SubtitleTrack, VideoPlayer } from 'expo-video';
import { useEffect, useRef, useState } from 'react';

import { refreshedAfterPlayback } from '@/lib/jellyfin/library';
import { reportProgress, reportStart, reportStop, type Stream, type Track } from '@/lib/jellyfin/playback';
import { seekTo, sourceOf, takePlayer } from '@/lib/player';
import { recall, remember, trackMemoryQueries, type Remembered } from '@/lib/track-memory';

const REPORT_MS = 10_000;
/** A failure this soon after reopening the stream is not retried: the stream itself is broken. */
const RECOVER_COOLDOWN_MS = 15_000;

/** A buffered player whose picture never arrives starts after this long anyway. */
const FIRST_FRAME_TIMEOUT_MS = 1500;

/**
 * Adopts the player preloaded for this stream (or creates one), starts it, and releases it on unmount.
 * `failure` is set once recovery has given up; `retry` reopens the stream where it stopped.
 *
 * A player that is already buffered waits for `onFirstFrame`, from the VideoView. Started before the
 * video has a surface, its sound and clock run ahead and the picture has to catch up, which delays
 * the picture and starts it after the sound.
 */
export function usePlayer(stream: Stream, startSeconds: number) {
  const [player] = useState(() => takePlayer(stream, startSeconds));
  const startTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (player.status === 'readyToPlay') {
      startTimer.current = setTimeout(() => {
        startTimer.current = undefined;
        player.play();
      }, FIRST_FRAME_TIMEOUT_MS);
    } else player.play();
    return () => {
      clearTimeout(startTimer.current);
      player.release();
    };
  }, [player]);
  const onFirstFrame = () => {
    if (startTimer.current === undefined) return;
    clearTimeout(startTimer.current);
    startTimer.current = undefined;
    player.play();
  };
  return { player, onFirstFrame, ...useRecovery(player, stream) };
}

function reopen(player: VideoPlayer, stream: Stream) {
  const position = player.currentTime;
  player.replace(sourceOf(stream));
  player.currentTime = position;
  player.play();
}

/**
 * The TV's hardware decoders occasionally die while flushing for a seek, which ExoPlayer reports as
 * a fatal error. Reopening the stream at the same position recovers from that; a second failure
 * shortly after is reported as `failure`, for the user to retry or leave.
 */
function useRecovery(player: VideoPlayer, stream: Stream) {
  const lastRecovery = useRef(0);
  const [failure, setFailure] = useState<PlayerError | null>(null);
  useEventListener(player, 'statusChange', ({ status, error }) => {
    if (status !== 'error') return;
    if (Date.now() - lastRecovery.current < RECOVER_COOLDOWN_MS) return setFailure(error ?? { message: '' });
    lastRecovery.current = Date.now();
    reopen(player, stream);
  });
  const retry = () => {
    setFailure(null);
    // A failure right after a manual retry is shown again rather than retried behind the user's back.
    lastRecovery.current = Date.now();
    reopen(player, stream);
  };
  return { failure, retry };
}

/** Chosen tracks by server stream index; a subtitle of `null` is off. */
type Selection = { audio: number | null; subtitle: number | null };

type PlayerTrack = AudioTrack | SubtitleTrack;

/**
 * The player's track for a server track. The player lists the same tracks in the same order, so
 * they pair up by position; when the lists differ (a transcode, a track the player dropped) the
 * language decides.
 */
function playerTrackFor<T extends PlayerTrack>(track: Track, shown: Track[], available: T[]) {
  if (available.length === shown.length) return available[shown.findIndex(({ index }) => index === track.index)];
  return available.find(({ language }) => language && language === track.language);
}

/** The series' remembered tracks where this file has a match, otherwise the server's defaults. */
/** Switches the player to the selected tracks. Subtitles drawn by the overlay turn the player's off. */
function applySelection(player: VideoPlayer, tracks: Stream['tracks'], selection: Selection) {
  const audio = tracks.audio.find(({ index }) => index === selection.audio);
  const audioTrack = audio && playerTrackFor(audio, tracks.audio, player.availableAudioTracks);
  if (audioTrack) player.audioTrack = audioTrack;
  const subtitle = tracks.subtitles.find(({ index }) => index === selection.subtitle);
  const inPlayer = tracks.subtitles.filter(({ url }) => !url);
  player.subtitleTrack = subtitle && !subtitle.url ? (playerTrackFor(subtitle, inPlayer, player.availableSubtitleTracks) ?? null) : null;
}

function initialSelection({ audio, subtitles, defaultAudio, defaultSubtitle }: Stream['tracks'], memory: Remembered | undefined): Selection {
  const recalledAudio = memory?.audio && recall(memory.audio, audio);
  const recalledSubtitle = memory?.subtitle && recall(memory.subtitle, subtitles);
  return {
    audio: recalledAudio?.index ?? defaultAudio,
    subtitle: memory?.subtitle === null ? null : (recalledSubtitle?.index ?? defaultSubtitle),
  };
}

/**
 * Audio and subtitle selection. Starts with what was last chosen for the series, else the server's
 * defaults; choices made here are remembered for the series' next episodes. Subtitles the player
 * cannot show itself are returned as `overlay` for the app to draw.
 *
 * `seriesId` is `null` for anything but an episode and `undefined` while the item is loading.
 */
export function useTracks(player: VideoPlayer, { tracks }: Stream, seriesId: string | null | undefined) {
  const queryClient = useQueryClient();
  const memory = useQuery({ ...trackMemoryQueries.series(seriesId ?? ''), enabled: Boolean(seriesId) });
  const [chosen, setChosen] = useState<Selection>();
  const settled = seriesId === null || memory.isFetched;
  const selection = chosen ?? (settled ? initialSelection(tracks, memory.data) : undefined);

  // Again on every load: reopening the stream after a decoder failure resets the player's tracks.
  useEventListener(player, 'sourceLoad', () => {
    if (selection) applySelection(player, tracks, selection);
  });
  // A preloaded player may have loaded before this subscribed; a new choice applies at once.
  // Keyed on the indexes, since the selection object itself may be rebuilt on any render.
  const audio = selection?.audio;
  const subtitle = selection?.subtitle;
  useEffect(() => {
    if (audio === undefined || subtitle === undefined) return;
    if (player.status === 'readyToPlay') applySelection(player, tracks, { audio, subtitle });
  }, [player, tracks, audio, subtitle]);

  const select = (kind: 'audio' | 'subtitle', track: Track | null) => {
    setChosen({ audio: selection?.audio ?? null, subtitle: selection?.subtitle ?? null, [kind]: track?.index ?? null });
    if (!seriesId) return;
    remember(seriesId, kind, track).then((updated) => queryClient.setQueryData(trackMemoryQueries.series(seriesId).queryKey, updated));
  };

  return {
    audio: tracks.audio,
    subtitles: tracks.subtitles,
    selection,
    select,
    overlay: tracks.subtitles.find(({ index }) => index === selection?.subtitle)?.url,
  };
}

export type Tracks = ReturnType<typeof useTracks>;

/** Keeps the server's view of this session current, including pauses for the dashboard. */
export function usePlaybackReporting(player: VideoPlayer, stream: Stream, startSeconds: number) {
  const queryClient = useQueryClient();
  const progress = useRef({ positionSeconds: startSeconds, isPaused: false });

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    progress.current = { ...progress.current, positionSeconds: currentTime };
  });
  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    progress.current = { ...progress.current, isPaused: !isPlaying };
    reportProgress(stream, progress.current);
  });

  useEffect(() => {
    reportStart(stream, progress.current);
    const timer = setInterval(() => reportProgress(stream, progress.current), REPORT_MS);
    return () => {
      clearInterval(timer);
      // A stopped play session must not be reused: replaying would mount a player on the
      // stale stream and then remount it once the fresh one arrives.
      queryClient.removeQueries({ queryKey: ['stream', stream.itemId] });
      // Refreshes resume points everywhere, but never a stream: refetching the one the next
      // player is using would swap its session and remount it. Home's random picks stay put too.
      reportStop(stream, progress.current).then(() => queryClient.invalidateQueries({ predicate: refreshedAfterPlayback }));
    };
  }, [stream, queryClient]);
}

/** A burst of presses ends once none has come for this long; then the last target is sought. */
const BURST_MS = 400;
/** Holding a direction moves the target every tick, starting at duration / HOLD_STEPS per tick… */
const HOLD_TICK_MS = 100;
const HOLD_STEPS = 200;
const HOLD_MIN_STEP_S = 5;
/** …and speeding up to this many times that over HOLD_RAMP_MS. */
const HOLD_MAX_SPEEDUP = 3;
const HOLD_RAMP_MS = 2000;
/** The player counts as arrived once it reports a time this close to the target (seeks snap to keyframes). */
const ARRIVED_S = 7;
/** Stop waiting for the player to report the new position after this long. */
const ARRIVE_TIMEOUT_MS = 2500;

/**
 * Seeking by remote. A single press seeks at once; further presses in quick succession only move
 * the target and are sought together when they stop, so tapping does not restart buffering each
 * time. Holding a direction (`startHold`/`endHold`) sweeps the target, faster the longer it is held,
 * and seeks on release. The target stays on screen until the player reports being there, so the
 * timeline never flashes back to the old position.
 */
export function useScrub(player: VideoPlayer, duration: number) {
  const [target, setTarget] = useState<number | null>(null);
  const shown = useRef<number | null>(null);
  /** Position of the last seek, until the player reports it. */
  const sought = useRef<number | null>(null);
  const bursting = useRef(false);
  const holding = useRef(false);
  const burstTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const arriveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const holdTimer = useRef<ReturnType<typeof setInterval>>(undefined);

  useEffect(
    () => () => {
      clearTimeout(burstTimer.current);
      clearTimeout(arriveTimer.current);
      clearInterval(holdTimer.current);
    },
    [],
  );

  const show = (value: number | null) => {
    shown.current = value;
    setTarget(value);
  };

  const arrived = () => {
    clearTimeout(arriveTimer.current);
    sought.current = null;
    if (!bursting.current && !holding.current) show(null);
  };

  const seek = (to: number) => {
    seekTo(player, to);
    sought.current = to;
    clearTimeout(arriveTimer.current);
    arriveTimer.current = setTimeout(arrived, ARRIVE_TIMEOUT_MS);
  };

  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (sought.current != null && !bursting.current && !holding.current && Math.abs(currentTime - sought.current) < ARRIVED_S) arrived();
  });

  const move = (seconds: number) => {
    const from = shown.current ?? player.currentTime;
    const next = Math.max(0, Math.min(duration || Infinity, from + seconds));
    show(next);
    return next;
  };

  const by = (seconds: number) => {
    if (holding.current) return;
    const next = move(seconds);
    if (!bursting.current) seek(next);
    bursting.current = true;
    clearTimeout(burstTimer.current);
    burstTimer.current = setTimeout(() => {
      bursting.current = false;
      if (shown.current != null && shown.current !== sought.current) seek(shown.current);
      else if (sought.current == null) show(null);
    }, BURST_MS);
  };

  const startHold = (direction: 1 | -1) => {
    if (holding.current) return;
    holding.current = true;
    bursting.current = false;
    clearTimeout(burstTimer.current);
    const began = Date.now();
    const step = Math.max(HOLD_MIN_STEP_S, (duration || 0) / HOLD_STEPS) * direction;
    move(step);
    holdTimer.current = setInterval(() => {
      move(step * Math.min(HOLD_MAX_SPEEDUP, 1 + (Date.now() - began) / HOLD_RAMP_MS));
    }, HOLD_TICK_MS);
  };

  const endHold = () => {
    if (!holding.current) return;
    holding.current = false;
    clearInterval(holdTimer.current);
    if (shown.current != null) seek(shown.current);
  };

  return { target, by, startHold, endHold };
}
