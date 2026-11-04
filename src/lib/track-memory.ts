import { queryOptions } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';

import type { Track } from './jellyfin/playback';

/** What identifies a track across episodes; stream indices differ from file to file. */
const trackTraits = z.object({ language: z.string().nullish(), title: z.string().nullish(), forced: z.boolean() });

type TrackTraits = z.infer<typeof trackTraits>;

/** A series' last chosen tracks. A subtitle of `null` means subtitles were turned off. */
const remembered = z.object({ audio: trackTraits.optional(), subtitle: trackTraits.nullable().optional() });

export type Remembered = z.infer<typeof remembered>;

const keyFor = (seriesId: string) => `mako.tracks.${seriesId}`;

async function read(seriesId: string): Promise<Remembered> {
  const stored = await SecureStore.getItemAsync(keyFor(seriesId));
  const parsed = remembered.safeParse(stored ? parseJson(stored) : {});
  return parsed.success ? parsed.data : {};
}

/** A corrupt stored value is forgotten rather than breaking track choice for the series for good. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export const trackMemoryQueries = {
  series: (seriesId: string) =>
    queryOptions({ queryKey: ['trackMemory', seriesId], staleTime: Infinity, queryFn: () => read(seriesId) }),
};

const traitsOf = ({ language, title, forced }: Track): TrackTraits => ({ language, title, forced });

/** Stores a choice made in the player and returns the series' updated memory. */
export async function remember(seriesId: string, kind: 'audio' | 'subtitle', track: Track | null): Promise<Remembered> {
  const next = { ...(await read(seriesId)), [kind]: track && traitsOf(track) };
  await SecureStore.setItemAsync(keyFor(seriesId), JSON.stringify(next));
  return next;
}

/**
 * The track most like a remembered one: the same language, preferring the same title and
 * forcedness (so "Signs & Songs" stays apart from full subtitles). Undefined when no track has
 * that language, and the server's choice applies.
 */
export function recall(traits: TrackTraits, tracks: Track[]) {
  const sameLanguage = tracks.filter(({ language }) => (language ?? null) === (traits.language ?? null));
  return (
    sameLanguage.find(({ title, forced }) => title === (traits.title ?? undefined) && forced === traits.forced) ??
    sameLanguage.find(({ forced }) => forced === traits.forced) ??
    sameLanguage[0]
  );
}
