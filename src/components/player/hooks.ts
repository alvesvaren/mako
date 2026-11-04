import { useQueryClient } from '@tanstack/react-query';
import { useEventListener } from 'expo';
import type { VideoPlayer } from 'expo-video';
import { useEffect, useRef, useState } from 'react';

import { reportProgress, reportStart, reportStop, type Stream } from '@/lib/jellyfin/playback';
import { sourceOf, takePlayer } from '@/lib/player';

const REPORT_MS = 10_000;
/** A failure this soon after reopening the stream is not retried: the stream itself is broken. */
const RECOVER_COOLDOWN_MS = 15_000;

/** Adopts the player preloaded for this stream (or creates one), starts it, and releases it on unmount. */
export function usePlayer(stream: Stream, startSeconds: number) {
  const [player] = useState(() => takePlayer(stream, startSeconds));
  useEffect(() => {
    player.play();
    return () => player.release();
  }, [player]);
  useRecovery(player, stream);
  return player;
}

/**
 * The TV's hardware decoders occasionally die while flushing for a seek, which ExoPlayer reports as
 * a fatal error. Reopening the stream at the same position recovers from that; a second failure
 * shortly after is left on screen.
 */
function useRecovery(player: VideoPlayer, stream: Stream) {
  const lastRecovery = useRef(0);
  useEventListener(player, 'statusChange', ({ status }) => {
    if (status !== 'error' || Date.now() - lastRecovery.current < RECOVER_COOLDOWN_MS) return;
    lastRecovery.current = Date.now();
    const position = player.currentTime;
    player.replace(sourceOf(stream));
    player.currentTime = position;
    player.play();
  });
}

/**
 * Selects the user's preferred audio and subtitle tracks as decided by the server. Only applied
 * when the player and server agree on the track count, since tracks are matched by position.
 */
export function useDefaultTracks(player: VideoPlayer, { tracks }: Stream) {
  const apply = () => {
    const { availableAudioTracks: audio, availableSubtitleTracks: subtitles } = player;
    if (tracks.audio.defaultIndex != null && audio.length === tracks.audio.titles.length) {
      player.audioTrack = audio[tracks.audio.defaultIndex];
    }
    if (subtitles.length === tracks.subtitle.titles.length) {
      player.subtitleTrack = tracks.subtitle.defaultIndex == null ? null : subtitles[tracks.subtitle.defaultIndex];
    }
  };
  useEventListener(player, 'sourceLoad', apply);
  // A preloaded player may have finished loading before this screen subscribed.
  useEffect(() => {
    if (player.status === 'readyToPlay') apply();
  }, [player]);
}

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
      // player is using would swap its session and remount it.
      reportStop(stream, progress.current).then(() => queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'stream' }));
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
    player.currentTime = to;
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
