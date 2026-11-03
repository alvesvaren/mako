import { useQueryClient } from '@tanstack/react-query';
import { useEventListener } from 'expo';
import type { VideoPlayer } from 'expo-video';
import { useEffect, useRef, useState } from 'react';

import { reportProgress, reportStart, reportStop, type Stream } from '@/lib/jellyfin/playback';

const REPORT_MS = 10_000;
const SCRUB_COMMIT_MS = 650;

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
      reportStop(stream, progress.current).then(() => queryClient.invalidateQueries());
    };
  }, [stream, queryClient]);
}

/**
 * Collects repeated seek presses into one target and seeks once the presses stop,
 * so holding right does not restart buffering on every step.
 */
export function useScrub(player: VideoPlayer, duration: number) {
  const [target, setTarget] = useState<number | null>(null);
  const pending = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const by = (seconds: number) => {
    const next = Math.max(0, Math.min(duration || Infinity, (pending.current ?? player.currentTime) + seconds));
    pending.current = next;
    setTarget(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      player.currentTime = next;
      pending.current = null;
      setTarget(null);
    }, SCRUB_COMMIT_MS);
  };

  return { target, by };
}
