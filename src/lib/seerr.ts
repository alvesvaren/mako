import { queryOptions } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';

import { localeTag, t } from '@/i18n';

import { api, buildUrl, HttpError } from './jellyfin/api';
import { requireSession } from './session';
import { fetchStreamyfinSettings } from './streamyfin';

const OVERRIDE_KEY = 'mako.seerrUrl';
const PROBE_TIMEOUT_MS = 3000;
const SEERR_PORT = 5055;
const TMDB_IMAGE = 'https://image.tmdb.org/t/p';

/** Seerr's MediaStatus enum (server/constants/media.ts), used for titles and for their seasons. */
export const MediaStatus = { Unknown: 1, Pending: 2, Processing: 3, PartiallyAvailable: 4, Available: 5, Blocklisted: 6, Deleted: 7 } as const;

const download = z.object({
  size: z.number(),
  sizeLeft: z.number(),
  estimatedCompletionTime: z.string().nullish(),
  /** Series only: the episode this item of Sonarr's queue is for. */
  episode: z.object({ seasonNumber: z.number(), episodeNumber: z.number() }).nullish(),
});

export type Download = z.infer<typeof download>;

/** Seerr's MediaRequestStatus enum (server/constants/media.ts), for whole requests and for their seasons. */
const RequestStatus = { Pending: 1, Approved: 2, Declined: 3, Failed: 4, Completed: 5 } as const;

/** One season of a series request (Seerr's SeasonRequest entity). */
const seasonRequest = z.object({ seasonNumber: z.number(), status: z.number() });

const mediaRequest = z.object({
  id: z.number(),
  status: z.number(),
  requestedBy: z.object({ id: z.number() }),
  is4k: z.boolean().nullish(),
  /** Series only: the seasons this request asked for. */
  seasons: z.array(seasonRequest).nullish(),
});

/** Whether one season of a series is in the library (Seerr's Season entity, not TMDB's season). */
const seasonInfo = z.object({ seasonNumber: z.number(), status: z.number() });

/** Seerr's record of a title: its status, its requests, and the active downloads while Radarr/Sonarr fetch it. */
const mediaInfo = z.object({
  id: z.number(),
  status: z.number(),
  downloadStatus: z.array(download).nullish(),
  requests: z.array(mediaRequest).nullish(),
  /** Series only: per-season status. Seasons Seerr has never tracked are absent. */
  seasons: z.array(seasonInfo).nullish(),
});

export type MediaInfo = z.infer<typeof mediaInfo>;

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
  mediaInfo: mediaInfo.nullish(),
});

export type SeerrResult = z.infer<typeof searchResult> & { mediaType: 'movie' | 'tv' };

type SeerrOptions = { method?: 'GET' | 'POST' | 'DELETE'; query?: Record<string, string | number>; body?: unknown; signal?: AbortSignal };

/** Cookies from Seerr's session are kept by the native HTTP client between calls. */
async function seerr<S extends z.ZodType>(base: string, path: string, schema: S, { method = 'GET', query, body, signal }: SeerrOptions = {}) {
  const response = await fetch(buildUrl(base, `api/v1/${path}`, query), {
    method,
    signal,
    credentials: 'include',
    headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new HttpError(response.status, (await serverMessage(response)) ?? `Seerr ${path} → ${response.status}`);
  const text = await response.text();
  return schema.parse(text ? JSON.parse(text) : undefined) as z.infer<S>;
}

/** Seerr explains refusals in a `{ message }` body, such as "Series Quota exceeded." */
async function serverMessage(response: Response) {
  const body: unknown = await response.json().catch(() => undefined);
  const parsed = z.object({ message: z.string().min(1) }).safeParse(body);
  return parsed.success ? parsed.data.message : undefined;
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

/** Seerr's Permission flags that allow managing everyone's requests. */
const ADMIN = 2;
const MANAGE_REQUESTS = 16;

/** Who Seerr's cookie signs in as, and the Jellyfin user that account belongs to. */
const me = z
  .object({ id: z.number(), displayName: z.string().nullish(), permissions: z.number(), jellyfinUserId: z.string().nullish() })
  .transform(({ permissions, jellyfinUserId, ...user }) => ({
    jellyfinUserId,
    user: { ...user, canManage: (permissions & (ADMIN | MANAGE_REQUESTS)) !== 0 },
  }));

export type SeerrUser = z.infer<typeof me>['user'];

const sameId = (a: string, b: string) => a.replaceAll('-', '').toLowerCase() === b.replaceAll('-', '').toLowerCase();

/**
 * Seerr's cookie outlives a switch of Jellyfin user, so a Seerr session that belongs to someone else is
 * replaced by signing in again as the active user.
 */
async function connect() {
  const base = await discover();
  if (!base) return null;
  const current = await seerr(base, 'auth/me', me).catch((error: unknown) => {
    if (error instanceof HttpError && error.status === 401) return null;
    throw error;
  });
  if (current?.jellyfinUserId && sameId(current.jellyfinUserId, requireSession().userId)) return { base, user: current.user };
  await signIn(base);
  const { user } = await seerr(base, 'auth/me', me);
  return { base, user };
}

export async function setSeerrOverride(url: string) {
  const trimmed = url.trim();
  if (trimmed) await SecureStore.setItemAsync(OVERRIDE_KEY, normalize(trimmed));
  else await SecureStore.deleteItemAsync(OVERRIDE_KEY);
}

export const getSeerrOverride = () => SecureStore.getItemAsync(OVERRIDE_KEY);

const episodeRef = z.object({
  airDate: z.string().nullish(),
  seasonNumber: z.number(),
  episodeNumber: z.number(),
  name: z.string().nullish(),
});

export type EpisodeRef = z.infer<typeof episodeRef>;

/** One season as TMDB lists it, every announced episode included (Seerr's `tv/:id/season/:n`). */
const seasonDetails = z.object({
  seasonNumber: z.number(),
  episodes: z.array(episodeRef.extend({ stillPath: z.string().nullish() })),
});

export type SeasonDetails = z.infer<typeof seasonDetails>;

/** A season as TMDB describes it, in a series' details. */
const tmdbSeason = z.object({
  seasonNumber: z.number(),
  name: z.string().nullish(),
  episodeCount: z.number().nullish(),
  airDate: z.string().nullish(),
});

const details = searchResult.omit({ mediaType: true }).extend({
  /** TV only: the next episode TMDB knows an air date for. */
  nextEpisodeToAir: episodeRef.nullish(),
  /** TV only: every season TMDB knows, specials (season 0) included. */
  seasons: z.array(tmdbSeason).nullish(),
});

export type SeerrDetails = z.infer<typeof details>;

const requestPage = z.object({
  results: z.array(z.object({ media: mediaInfo.extend({ tmdbId: z.number(), mediaType: z.enum(['movie', 'tv']) }) })),
});

export type RequestedMedia = z.infer<typeof requestPage>['results'][number]['media'];

const REQUESTED_LIMIT = 40;
const DOWNLOAD_POLL_MS = 30_000;

/**
 * Requested titles that are not in the library yet: awaiting approval, downloading, or not released.
 * Seerr's `unavailable` filter keeps pending and approved requests whose media is not fully available.
 * Users without permission to see others' requests get only their own.
 */
async function fetchRequested(base: string, signal: AbortSignal) {
  const { results } = await seerr(base, 'request', requestPage, {
    query: { take: REQUESTED_LIMIT, skip: 0, filter: 'unavailable', sort: 'added' },
    signal,
  });
  const unique = new Map(results.map(({ media }) => [`${media.mediaType}-${media.tmdbId}`, media]));
  return [...unique.values()].filter(({ status }) => status !== MediaStatus.Available);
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

  /** Every episode of one season of a series, by TMDB id. */
  season: (base: string | undefined, tmdbId: number, seasonNumber: number) =>
    queryOptions({
      queryKey: ['seerr', 'season', base, tmdbId, seasonNumber],
      enabled: Boolean(base && tmdbId),
      queryFn: ({ signal }) => seerr(base ?? '', `tv/${tmdbId}/season/${seasonNumber}`, seasonDetails, { signal }),
    }),

  /** Polled while anything downloads, so progress stays current. */
  requested: (base: string | undefined) =>
    queryOptions({
      queryKey: ['seerr', 'requested', base],
      enabled: Boolean(base),
      queryFn: ({ signal }) => fetchRequested(base ?? '', signal),
      refetchInterval: ({ state }) => (state.data?.some(({ downloadStatus }) => downloadStatus?.length) ? DOWNLOAD_POLL_MS : false),
    }),
};

export const statusLabel: Partial<Record<number, string>> = {
  [MediaStatus.Pending]: t.request.statusPending,
  [MediaStatus.Processing]: t.request.statusProcessing,
  [MediaStatus.PartiallyAvailable]: t.request.statusPartial,
  [MediaStatus.Available]: t.request.statusAvailable,
  [MediaStatus.Blocklisted]: t.request.statusBlocklisted,
};

/** Whether a TMDB `YYYY-MM-DD` date is today or later, in local time. */
const notPast = (date: string) => new Date(`${date.slice(0, 10)}T23:59:59`).getTime() >= Date.now();

/** `14 nov`, with the year only when it is not this year. */
export function formatDay(date: string) {
  const parsed = new Date(`${date.slice(0, 10)}T12:00:00`);
  const sameYear = parsed.getFullYear() === new Date().getFullYear();
  return parsed.toLocaleDateString(localeTag, { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

const DAY_MS = 24 * 60 * 60_000;

/** Whole days from today to a TMDB date, in local time: 0 today, 1 tomorrow, negative when past. */
export function daysUntil(date: string) {
  const day = new Date(`${date.slice(0, 10)}T12:00:00`);
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  return Math.round((day.getTime() - today.getTime()) / DAY_MS);
}

/** `today`, `tomorrow`, or the weekday and date such as `Fri 14 Nov`: weekly series air on a set day. */
export function formatAirDay(date: string) {
  const days = daysUntil(date);
  if (days === 0) return t.request.today;
  if (days === 1) return t.request.tomorrow;
  const weekday = new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString(localeTag, { weekday: 'short' });
  return `${weekday} ${formatDay(date)}`;
}

/** TMDB's stand-in until an episode has a title, such as "Episode 5" or "Avsnitt 5". */
const placeholderName = /^[^\d\s]+ \d+$/;

const realName = (name: string | null | undefined) => (name && !placeholderName.test(name.trim()) ? name : undefined);

/**
 * The next episode of a series in TMDB's schedule, while its air date is today or later, without a
 * stand-in name. Seerr passes on only this one episode of TMDB's schedule.
 */
export function nextEpisode({ nextEpisodeToAir: next }: Pick<SeerrDetails, 'nextEpisodeToAir'>) {
  if (!next?.airDate || !notPast(next.airDate)) return undefined;
  return { ...next, airDate: next.airDate, name: realName(next.name) };
}

export type NextEpisode = NonNullable<ReturnType<typeof nextEpisode>>;


/** When a requested title can be expected: the next episode's or the premiere's date, while not yet past. */
export function upcomingLabel({ nextEpisodeToAir: next, releaseDate, firstAirDate }: Pick<SeerrDetails, 'releaseDate' | 'firstAirDate' | 'nextEpisodeToAir'>) {
  if (next?.airDate && notPast(next.airDate)) return t.request.nextEpisode(next.seasonNumber, next.episodeNumber, formatDay(next.airDate));
  const release = releaseDate ?? firstAirDate;
  if (release && notPast(release)) return t.request.premiere(formatDay(release));
  return undefined;
}

/** Combined progress of a title's downloads, and when the last one should finish. */
export function downloadProgress(downloads: Download[]) {
  const size = downloads.reduce((sum, { size }) => sum + size, 0);
  if (!size) return undefined;
  const left = downloads.reduce((sum, { sizeLeft }) => sum + sizeLeft, 0);
  const finishes = downloads.flatMap(({ estimatedCompletionTime: eta }) => (eta ? [new Date(eta).getTime()] : []));
  return { percent: Math.round(((size - left) / size) * 100), eta: finishes.length ? new Date(Math.max(...finishes)) : undefined };
}

/**
 * The requests on a title this user may withdraw: their own while awaiting approval, or any with the
 * right to manage requests, as Seerr itself allows.
 */
export function withdrawable({ requests }: MediaInfo, user: SeerrUser) {
  return (requests ?? []).filter(({ status, requestedBy }) => user.canManage || (requestedBy.id === user.id && status === RequestStatus.Pending));
}

/**
 * Withdraws a title: removes it from Radarr/Sonarr if it was already sent there, so the download is not
 * imported after all, then deletes the requests. Without the first step an approved title still arrives.
 */
export async function withdrawMedia(base: string, media: MediaInfo, user: SeerrUser) {
  if (user.canManage && media.status === MediaStatus.Processing) await seerr(base, `media/${media.id}/file`, z.unknown(), { method: 'DELETE' });
  await Promise.all(withdrawable(media, user).map(({ id }) => seerr(base, `request/${id}`, z.unknown(), { method: 'DELETE' })));
}

/**
 * Requests a title. For a series, `seasons` lists the season numbers to add; without it Seerr takes every
 * season not already requested or available, leaving out specials and seasons without episodes.
 */
export function requestMedia(base: string, { mediaType, id }: Pick<SeerrResult, 'mediaType' | 'id'>, seasons?: number[]) {
  return seerr(base, 'request', z.unknown(), {
    method: 'POST',
    body: { mediaType, mediaId: id, ...(mediaType === 'tv' ? { seasons: seasons ?? 'all' } : {}) },
  });
}

/**
 * Where one season of a series stands: in the library (`available`, `partial`), sent to Sonarr
 * (`processing`), awaiting approval (`requested`), blocklisted, or free to request (`missing`).
 */
export type SeasonState = 'available' | 'partial' | 'processing' | 'requested' | 'blocked' | 'missing';

export type SeasonEntry = {
  seasonNumber: number;
  name?: string | null;
  episodeCount?: number | null;
  airDate?: string | null;
  state: SeasonState;
};

/** Season statuses Seerr lets a request add again, as its own check on new requests does. */
const requestableStatus = new Set<number>([MediaStatus.Unknown, MediaStatus.Deleted]);

const stateOfStatus: Partial<Record<number, SeasonState>> = {
  [MediaStatus.Pending]: 'requested',
  [MediaStatus.Processing]: 'processing',
  [MediaStatus.PartiallyAvailable]: 'partial',
  [MediaStatus.Available]: 'available',
};

/**
 * A season's state from its library status and the title's open requests. Like Seerr, any non-4K
 * request that is not declined or completed holds its seasons, even before the season has a status.
 */
export function seasonState(seasonNumber: number, { seasons, requests }: Pick<MediaInfo, 'seasons' | 'requests'>): SeasonState {
  const status = seasons?.find((season) => season.seasonNumber === seasonNumber)?.status ?? MediaStatus.Unknown;
  if (!requestableStatus.has(status)) return stateOfStatus[status] ?? 'blocked';
  const open = (requests ?? []).filter(({ is4k, status }) => !is4k && status !== RequestStatus.Declined && status !== RequestStatus.Completed);
  const holding = open.filter((request) => request.seasons?.some((season) => season.seasonNumber === seasonNumber));
  if (!holding.length) return 'missing';
  const approved = holding.some(
    ({ status, seasons }) =>
      status === RequestStatus.Approved || seasons?.some((season) => season.seasonNumber === seasonNumber && season.status === RequestStatus.Approved),
  );
  return approved ? 'processing' : 'requested';
}

/**
 * A series' seasons in order, each with its state. Specials (season 0) are left out unless they are all
 * there is: Seerr accepts them only when the server has specials turned on.
 */
export function seasonEntries({ seasons, mediaInfo }: Pick<SeerrDetails, 'seasons' | 'mediaInfo'>): SeasonEntry[] {
  const all = [...(seasons ?? [])].sort((a, b) => a.seasonNumber - b.seasonNumber);
  const regular = all.filter(({ seasonNumber }) => seasonNumber > 0);
  return (regular.length ? regular : all).map((season) => ({ ...season, state: seasonState(season.seasonNumber, mediaInfo ?? {}) }));
}

/** Seasons that can be picked for a request. */
export const requestableSeasons = (entries: SeasonEntry[]) => entries.filter(({ state }) => state === 'missing');

/**
 * What "request the missing seasons" asks for: requestable seasons that have episodes, like Seerr's own
 * "all seasons". A season announced without episodes can still be picked by itself.
 */
export const missingSeasons = (entries: SeasonEntry[]) => requestableSeasons(entries).filter(({ episodeCount }) => (episodeCount ?? 1) > 0);

/** The season numbers a request sends: the picked seasons still requestable, or else every missing one. */
export function seasonsToRequest(entries: SeasonEntry[], picked: ReadonlySet<number>) {
  const chosen = requestableSeasons(entries).filter(({ seasonNumber }) => picked.has(seasonNumber));
  return (chosen.length ? chosen : missingSeasons(entries)).map(({ seasonNumber }) => seasonNumber);
}

export function tmdbImage(path: string | null | undefined, width: 'w300' | 'w780' | 'w1280') {
  return path ? `${TMDB_IMAGE}/${width}${path}` : undefined;
}

/**
 * An episode still at card size. Seerr's season episodes carry whole addresses: TMDB's at original size,
 * or TVDB's where Seerr takes anime from TVDB. A bare path is TMDB's.
 */
export function stillUrl(still: string | null | undefined) {
  if (!still) return undefined;
  if (!still.startsWith('http')) return tmdbImage(still, 'w300');
  return still.replace(/^(https:\/\/image\.tmdb\.org\/t\/p)\/original\/+/, '$1/w300/');
}

/**
 * How an episode the library lacks is coming along: in Sonarr's queue, sent to Sonarr with its season
 * (so it is fetched once out), awaiting approval, or not asked for.
 */
export type PendingState = 'downloading' | 'tracked' | 'requested' | 'untracked';

export type PendingEpisode = {
  seasonNumber: number;
  episodeNumber: number;
  name?: string;
  airDate?: string;
  stillPath?: string | null;
  /** Out already; false for an episode airing today or without a date. */
  aired: boolean;
  state: PendingState;
  download?: NonNullable<ReturnType<typeof downloadProgress>>;
};

/**
 * Seasons whose episodes Sonarr has, or will have once they air. Seerr has no word on single episodes
 * Sonarr leaves unmonitored, so every episode of such a season counts.
 */
const trackedStates = new Set<SeasonState>(['available', 'partial', 'processing']);

/**
 * The episodes of a season TMDB lists and the library lacks, each with how it is coming along.
 * `owned` is the episode numbers the library has; `state` is the season's own, from `seasonState`.
 */
export function pendingEpisodes(season: SeasonDetails, owned: ReadonlySet<number>, state: SeasonState, downloads: Download[]): PendingEpisode[] {
  // The library numbers past TMDB's last episode: the two split the series differently, so nothing matches.
  const last = Math.max(0, ...season.episodes.map(({ episodeNumber }) => episodeNumber));
  if ([...owned].some((number) => number > last)) return [];
  return season.episodes
    .filter(({ episodeNumber }) => episodeNumber > 0 && !owned.has(episodeNumber))
    .map(({ seasonNumber, episodeNumber, name, airDate, stillPath }) => {
      const download = downloadProgress(
        downloads.filter(({ episode }) => episode?.seasonNumber === seasonNumber && episode.episodeNumber === episodeNumber),
      );
      return {
        seasonNumber,
        episodeNumber,
        name: realName(name),
        airDate: airDate || undefined,
        stillPath,
        aired: Boolean(airDate && !notPast(airDate)),
        state: download ? 'downloading' : trackedStates.has(state) ? 'tracked' : state === 'requested' ? 'requested' : 'untracked',
        download,
      };
    });
}

/**
 * Whether TMDB lists every season the library has. Not so for much anime, which TMDB keeps in one long
 * season where the library has TVDB's seasons: then neither its episodes nor its seasons line up.
 */
export function sameSeasons(entries: SeasonEntry[], librarySeasons: number[]) {
  const listed = new Set(entries.map(({ seasonNumber }) => seasonNumber));
  return librarySeasons.every((number) => number <= 0 || listed.has(number));
}

/**
 * Seasons Seerr lists that the library has none of yet, worth a tab of their own: ones on their way or
 * requested, and ones still to premiere. Missing seasons long out are left to the request screen.
 */
export function unlistedSeasons(entries: SeasonEntry[], listed: ReadonlySet<number>) {
  return entries.filter(
    ({ seasonNumber, state, airDate }) =>
      seasonNumber > 0 &&
      !listed.has(seasonNumber) &&
      (trackedStates.has(state) || state === 'requested' || Boolean(airDate && notPast(airDate))),
  );
}
