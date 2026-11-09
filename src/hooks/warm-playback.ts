import { useQueries, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';

import { resumeSeconds, type BaseItem } from '@/lib/jellyfin/api';
import { playbackQueries } from '@/lib/jellyfin/playback';
import { discardWarm, warmUp } from '@/lib/player';

/** Only preload once the user lingers, so quickly browsing past items starts no streams. */
const WARM_DELAY_MS = 500;

type Options = {
  /** While false the stream stays closed, for when something on screen must not stutter. */
  active?: boolean;
  delayMs?: number;
};

/**
 * Negotiates and preloads the stream for the likely next press, so pressing play only has to start a
 * player that is already buffered. Losing the item cancels the negotiation and releases the player.
 *
 * Opening a stream makes ExoPlayer download, demux and hand embedded fonts to libass, which on the
 * TV's weak CPU stutters any list being scrolled at the same time.
 */
export function useWarmPlayback(item: BaseItem | null | undefined, { active = true, delayMs = WARM_DELAY_MS }: Options = {}) {
  const start = item ? resumeSeconds(item) : 0;
  const { data: stream } = useQuery({ ...playbackQueries.stream(item?.Id ?? '', start), enabled: Boolean(item) });
  useEffect(() => {
    if (!stream || !active) return;
    const timer = setTimeout(() => warmUp(stream, start), delayMs);
    return () => {
      clearTimeout(timer);
      discardWarm(stream);
    };
  }, [stream, start, active, delayMs]);
}

/**
 * Negotiates the streams of `items` without opening them, for the titles the user is likely to reach next.
 * Only one player can be preloaded on the TV: a second one waits for the first one's video decoder.
 */
export function useWarmStreams(items: BaseItem[]) {
  useQueries({ queries: items.map((item) => playbackQueries.stream(item.Id, resumeSeconds(item))) });
}
