import Constants from 'expo-constants';
import { z } from 'zod';

import { getDeviceId, requireSession } from '../session';

const CLIENT_NAME = 'Mako';
const DEVICE_NAME = 'Android TV';
const CLIENT_VERSION = Constants.expoConfig?.version ?? '0.0.0';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function authorization(token?: string, deviceId = getDeviceId()) {
  const fields = {
    Client: CLIENT_NAME,
    Device: DEVICE_NAME,
    DeviceId: deviceId,
    Version: CLIENT_VERSION,
    ...(token ? { Token: token } : {}),
  };
  const pairs = Object.entries(fields).map(([key, value]) => `${key}="${encodeURIComponent(value)}"`);
  return `MediaBrowser ${pairs.join(', ')}`;
}

type Query = Record<string, string | number | boolean | undefined>;

type RequestOptions = {
  method?: 'GET' | 'POST' | 'DELETE';
  query?: Query;
  body?: unknown;
  token?: string;
  /** Defaults to the active user's; a sign-in in progress has its own. */
  deviceId?: string;
  signal?: AbortSignal;
};

/** React Native's `URL` lacks a working `searchParams`, so URLs are assembled by hand. */
export function buildUrl(server: string, path: string, query: Query = {}) {
  const params = Object.entries(query)
    .filter((entry): entry is [string, string | number | boolean] => entry[1] !== undefined)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
  const base = `${server.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
  return params ? `${base}?${params}` : base;
}

/** The server did not answer in time: it is down, or out of reach, as behind a VPN that is off. */
export class NoAnswerError extends Error {}

/**
 * How long a request waits for the server to start answering. React Native's fetch on Android never gives up by
 * itself, so without this a server out of reach keeps the app loading until the system drops the connection,
 * minutes later. The answer itself may take longer to arrive.
 */
const ANSWER_TIMEOUT_MS = 10_000;

/** Calls a Jellyfin server and validates the JSON response. Pass `z.unknown()` for empty responses. */
export async function serverRequest<S extends z.ZodType>(
  server: string,
  path: string,
  schema: S,
  { method = 'GET', query, body, token, deviceId, signal }: RequestOptions = {},
): Promise<z.infer<S>> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel);
  let unanswered = false;
  const timer = setTimeout(() => {
    unanswered = true;
    controller.abort();
  }, ANSWER_TIMEOUT_MS);
  try {
    const response = await fetch(buildUrl(server, path, query), {
      method,
      signal: controller.signal,
      headers: {
        Authorization: authorization(token, deviceId),
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }).catch((error: unknown) => {
      throw unanswered ? new NoAnswerError(`${method} ${path}: no answer from ${server}`) : error;
    });
    clearTimeout(timer);
    if (!response.ok) throw new HttpError(response.status, `${method} ${path} → ${response.status}`);
    const text = await response.text();
    return schema.parse(text ? JSON.parse(text) : undefined);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

/** Same as `serverRequest`, against the signed-in server with the session token. */
export function api<S extends z.ZodType>(path: string, schema: S, options: Omit<RequestOptions, 'token'> = {}) {
  const { server, token } = requireSession();
  return serverRequest(server, path, schema, { ...options, token });
}

const userData = z.object({
  PlaybackPositionTicks: z.number().nullish(),
  PlayedPercentage: z.number().nullish(),
  Played: z.boolean().nullish(),
  IsFavorite: z.boolean().nullish(),
  /** When the user last played the item, or finished it. */
  LastPlayedDate: z.string().nullish(),
  UnplayedItemCount: z.number().nullish(),
});

const trickplayInfo = z.object({
  Width: z.number(),
  Height: z.number(),
  TileWidth: z.number(),
  TileHeight: z.number(),
  ThumbnailCount: z.number(),
  /** Milliseconds between thumbnails. */
  Interval: z.number(),
});

export type TrickplayInfo = z.infer<typeof trickplayInfo>;

export const baseItem = z.object({
  Id: z.string(),
  Name: z.string().nullish(),
  Type: z.string(),
  CollectionType: z.string().nullish(),
  Overview: z.string().nullish(),
  ProductionYear: z.number().nullish(),
  OfficialRating: z.string().nullish(),
  CommunityRating: z.number().nullish(),
  RunTimeTicks: z.number().nullish(),
  /** When the item was added to the library. */
  DateCreated: z.string().nullish(),
  /** Folders only: when something was last added inside, such as a series' newest episode. */
  DateLastMediaAdded: z.string().nullish(),
  Genres: z.array(z.string()).nullish(),
  /** Series only: `Continuing` or `Ended`, from the metadata provider. */
  Status: z.string().nullish(),
  SeriesId: z.string().nullish(),
  SeriesName: z.string().nullish(),
  SeasonId: z.string().nullish(),
  IndexNumber: z.number().nullish(),
  /** The last episode in a file holding several, such as E01–E02. */
  IndexNumberEnd: z.number().nullish(),
  ParentIndexNumber: z.number().nullish(),
  ImageTags: z.record(z.string(), z.string()).nullish(),
  BackdropImageTags: z.array(z.string()).nullish(),
  ParentBackdropItemId: z.string().nullish(),
  ParentBackdropImageTags: z.array(z.string()).nullish(),
  ParentThumbItemId: z.string().nullish(),
  ParentThumbImageTag: z.string().nullish(),
  ParentLogoItemId: z.string().nullish(),
  ParentLogoImageTag: z.string().nullish(),
  SeriesPrimaryImageTag: z.string().nullish(),
  ProviderIds: z.record(z.string(), z.string().nullish()).nullish(),
  UserData: userData.nullish(),
  /** Seek thumbnails by media source id, then by thumbnail width. Only on single-item responses. */
  Trickplay: z.record(z.string(), z.record(z.string(), trickplayInfo)).nullish(),
});

export type BaseItem = z.infer<typeof baseItem>;

export const itemList = z.object({
  Items: z.array(baseItem),
  TotalRecordCount: z.number().nullish(),
});

export const TICKS_PER_SECOND = 10_000_000;

/**
 * Where playback should resume. Played is not checked: Jellyfin clears the position when it marks an
 * item played, so a played item with a position is a rewatch in progress, and the server lists it
 * under Continue watching for that reason.
 */
export function resumeSeconds({ UserData }: BaseItem) {
  return Math.floor((UserData?.PlaybackPositionTicks ?? 0) / TICKS_PER_SECOND);
}

export function episodeLabel({ ParentIndexNumber, IndexNumber }: BaseItem) {
  if (IndexNumber == null) return undefined;
  return `S${ParentIndexNumber ?? 1}:E${IndexNumber}`;
}
