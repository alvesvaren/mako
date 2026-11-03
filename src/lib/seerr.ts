import { queryOptions } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';

import { api, buildUrl, HttpError } from './jellyfin/api';
import { requireSession } from './session';
import { fetchStreamyfinSettings } from './streamyfin';

const OVERRIDE_KEY = 'mako.seerrUrl';
const PROBE_TIMEOUT_MS = 3000;
const SEERR_PORT = 5055;
const TMDB_IMAGE = 'https://image.tmdb.org/t/p';

/** Seerr's MediaStatus enum. */
export const MediaStatus = { Unknown: 1, Pending: 2, Processing: 3, PartiallyAvailable: 4, Available: 5 } as const;

const searchResult = z.object({
  id: z.number(),
  mediaType: z.string(),
  title: z.string().nullish(),
  name: z.string().nullish(),
  overview: z.string().nullish(),
  posterPath: z.string().nullish(),
  backdropPath: z.string().nullish(),
  releaseDate: z.string().nullish(),
  firstAirDate: z.string().nullish(),
  mediaInfo: z.object({ status: z.number() }).nullish(),
});

export type SeerrResult = z.infer<typeof searchResult> & { mediaType: 'movie' | 'tv' };

type SeerrOptions = { method?: 'GET' | 'POST'; query?: Record<string, string | number>; body?: unknown; signal?: AbortSignal };

/** Cookies from Seerr's session are kept by the native HTTP client between calls. */
async function seerr<S extends z.ZodType>(base: string, path: string, schema: S, { method = 'GET', query, body, signal }: SeerrOptions = {}) {
  const response = await fetch(buildUrl(base, `api/v1/${path}`, query), {
    method,
    signal,
    credentials: 'include',
    headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new HttpError(response.status, `Seerr ${path} → ${response.status}`);
  return schema.parse(await response.json()) as z.infer<S>;
}

function normalize(input: string) {
  const trimmed = input.trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

async function isSeerr(base: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    await seerr(base, 'status', z.object({ version: z.string() }), { signal: controller.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function sameHostCandidate() {
  return requireSession().server.replace(/(:\d+)?(\/.*)?$/, `:${SEERR_PORT}`);
}

/** Finds Seerr: manual override, then the Streamyfin plugin's config, then port 5055 on the Jellyfin host. */
async function discover(): Promise<string | null> {
  const override = await SecureStore.getItemAsync(OVERRIDE_KEY);
  if (override) return override;
  const { seerrUrl: fromPlugin } = await fetchStreamyfinSettings();
  if (fromPlugin && (await isSeerr(normalize(fromPlugin)))) return normalize(fromPlugin);
  const sameHost = sameHostCandidate();
  return (await isSeerr(sameHost)) ? sameHost : null;
}

/**
 * Signs in without a password: Seerr opens a Quick Connect request against Jellyfin,
 * and this app approves it with the token it already holds.
 */
async function signIn(base: string) {
  const { code, secret } = await seerr(base, 'auth/jellyfin/quickconnect/initiate', z.object({ code: z.string(), secret: z.string() }), {
    method: 'POST',
  });
  await api('QuickConnect/Authorize', z.unknown(), { method: 'POST', query: { code, userId: requireSession().userId } });
  await seerr(base, 'auth/jellyfin/quickconnect/authenticate', z.unknown(), { method: 'POST', body: { secret } });
}

const me = z.object({ id: z.number(), displayName: z.string().nullish() });

async function connect() {
  const base = await discover();
  if (!base) return null;
  const user = await seerr(base, 'auth/me', me).catch(async (error: unknown) => {
    if (!(error instanceof HttpError) || error.status !== 401) throw error;
    await signIn(base);
    return seerr(base, 'auth/me', me);
  });
  return { base, user };
}

export async function setSeerrOverride(url: string) {
  const trimmed = url.trim();
  if (trimmed) await SecureStore.setItemAsync(OVERRIDE_KEY, normalize(trimmed));
  else await SecureStore.deleteItemAsync(OVERRIDE_KEY);
}

export const getSeerrOverride = () => SecureStore.getItemAsync(OVERRIDE_KEY);

const episodeRef = z.object({ airDate: z.string().nullish(), seasonNumber: z.number(), episodeNumber: z.number() });

const details = searchResult.omit({ mediaType: true }).extend({
  /** TV only: the next episode TMDB knows an air date for. */
  nextEpisodeToAir: episodeRef.nullish(),
});

export type SeerrDetails = z.infer<typeof details> & { mediaType: SeerrResult['mediaType'] };

const requestPage = z.object({
  results: z.array(z.object({ media: z.object({ tmdbId: z.number(), mediaType: z.string() }) })),
});

const UPCOMING_LIMIT = 20;

/**
 * Requested titles that are not in the library yet: awaiting approval, downloading, or not released.
 * Seerr's `unavailable` filter keeps pending and approved requests whose media is not fully available.
 * Users without permission to see others' requests get only their own.
 */
async function fetchUpcoming(base: string, signal: AbortSignal): Promise<SeerrDetails[]> {
  const { results } = await seerr(base, 'request', requestPage, {
    query: { take: UPCOMING_LIMIT * 2, skip: 0, filter: 'unavailable', sort: 'added' },
    signal,
  });
  const unique = new Map<string, { mediaType: SeerrResult['mediaType']; tmdbId: number }>();
  for (const { media } of results) {
    if (media.mediaType !== 'movie' && media.mediaType !== 'tv') continue;
    unique.set(`${media.mediaType}-${media.tmdbId}`, { mediaType: media.mediaType, tmdbId: media.tmdbId });
  }
  const settled = await Promise.allSettled(
    [...unique.values()]
      .slice(0, UPCOMING_LIMIT)
      .map(async ({ mediaType, tmdbId }) => ({ ...(await seerr(base, `${mediaType}/${tmdbId}`, details, { signal })), mediaType })),
  );
  return settled.flatMap((result) => (result.status === 'fulfilled' && result.value.mediaInfo?.status !== MediaStatus.Available ? [result.value] : []));
}

export const seerrQueries = {
  connection: () =>
    queryOptions({
      queryKey: ['seerr', 'connection'],
      queryFn: connect,
      staleTime: Infinity,
      retry: false,
    }),

  search: (base: string | undefined, term: string) =>
    queryOptions({
      queryKey: ['seerr', 'search', base, term],
      enabled: Boolean(base) && term.length >= 2,
      queryFn: ({ signal }) =>
        seerr(base ?? '', 'search', z.object({ results: z.array(searchResult) }), { query: { query: term, page: 1 }, signal }),
      select: ({ results }) => results.filter((result): result is SeerrResult => result.mediaType === 'movie' || result.mediaType === 'tv'),
    }),

  details: (base: string | undefined, mediaType: SeerrResult['mediaType'], id: number) =>
    queryOptions({
      queryKey: ['seerr', 'details', base, mediaType, id],
      enabled: Boolean(base),
      queryFn: ({ signal }) => seerr(base ?? '', `${mediaType}/${id}`, details, { signal }),
    }),

  upcoming: (base: string | undefined) =>
    queryOptions({
      queryKey: ['seerr', 'upcoming', base],
      enabled: Boolean(base),
      staleTime: 5 * 60 * 1000,
      queryFn: ({ signal }) => fetchUpcoming(base ?? '', signal),
    }),
};

export const statusLabel: Partial<Record<number, string>> = {
  [MediaStatus.Pending]: 'Begärd',
  [MediaStatus.Processing]: 'På väg',
  [MediaStatus.PartiallyAvailable]: 'Delvis',
  [MediaStatus.Available]: 'Finns',
};

const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

/** `14 nov`, with the year only when it is not this year. Dates are TMDB's `YYYY-MM-DD`. */
function formatDay(date: string) {
  const parsed = new Date(`${date.slice(0, 10)}T12:00:00`);
  const sameYear = parsed.getFullYear() === new Date().getFullYear();
  return parsed.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** When a requested title can be expected: the next episode's or the premiere's date while still ahead, else the year. */
export function upcomingLabel(media: Pick<SeerrDetails, 'releaseDate' | 'firstAirDate' | 'nextEpisodeToAir'>) {
  const now = today();
  const next = media.nextEpisodeToAir;
  if (next?.airDate && next.airDate >= now) return `S${next.seasonNumber}E${next.episodeNumber} ${formatDay(next.airDate)}`;
  const release = media.releaseDate ?? media.firstAirDate;
  if (release && release > now) return `Premiär ${formatDay(release)}`;
  return release?.slice(0, 4);
}

export function requestMedia(base: string, { mediaType, id }: Pick<SeerrResult, 'mediaType' | 'id'>) {
  return seerr(base, 'request', z.unknown(), {
    method: 'POST',
    body: { mediaType, mediaId: id, ...(mediaType === 'tv' ? { seasons: 'all' } : {}) },
  });
}

export function tmdbImage(path: string | null | undefined, width: 'w300' | 'w780' | 'w1280') {
  return path ? `${TMDB_IMAGE}/${width}${path}` : undefined;
}
