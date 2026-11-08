import { infiniteQueryOptions, queryOptions, type QueryKey } from '@tanstack/react-query';

import { z } from 'zod';

import type { LibrarySort, LibraryView } from '../library-view';
import { requireSession } from '../session';
import { api, baseItem, itemList, TICKS_PER_SECOND, type BaseItem } from './api';

const segmentType = z.enum(['Intro', 'Outro', 'Recap', 'Preview', 'Commercial', 'Unknown']);

const segment = z.object({ Id: z.string(), Type: segmentType.catch('Unknown'), StartTicks: z.number(), EndTicks: z.number() });

export type SegmentType = z.infer<typeof segmentType>;
export type Segment = { id: string; type: SegmentType; start: number; end: number };

const CARD_FIELDS = 'Overview,Genres,ProviderIds';
const ROW_LIMIT = 16;
/** The rows home merges and fills from several libraries hold a little more. */
const MIXED_ROW_LIMIT = 24;
const PAGE_SIZE = 60;
/** Enough watched episodes to date every series of a binge or two. */
const WATCHED_LIMIT = 100;

const userId = () => requireSession().userId;

/** Each order falls back on the title, so equal dates and years still list in a stable order. */
const SORT_PARAMS: Record<LibrarySort, { sortBy: string; sortOrder: string }> = {
  name: { sortBy: 'SortName', sortOrder: 'Ascending' },
  added: { sortBy: 'DateCreated,SortName', sortOrder: 'Descending,Ascending' },
  year: { sortBy: 'ProductionYear,PremiereDate,SortName', sortOrder: 'Descending,Descending,Ascending' },
};

/**
 * Libraries of things the app can play and browse. A mixed library has no type. Music, books, photos,
 * playlists, live TV and collections are left out: their items are nothing the grid or player shows.
 */
const VIDEO_LIBRARIES = new Set([undefined, null, 'movies', 'tvshows', 'homevideos', 'musicvideos']);

/** Titles a library grid or search lists: series as one card, and every kind of standalone video. */
const TITLE_TYPES = 'Movie,Series,Video,MusicVideo';

export const libraryQueries = {
  views: () =>
    queryOptions({
      queryKey: ['views'],
      queryFn: ({ signal }) => api('UserViews', itemList, { query: { userId: userId() }, signal }),
      select: ({ Items }) => Items.filter(({ CollectionType }) => VIDEO_LIBRARIES.has(CollectionType)),
    }),

  resume: () =>
    queryOptions({
      queryKey: ['resume'],
      queryFn: ({ signal }) =>
        api('UserItems/Resume', itemList, {
          query: { userId: userId(), limit: ROW_LIMIT, mediaTypes: 'Video', fields: CARD_FIELDS, enableImageTypes: 'Primary,Backdrop,Thumb,Logo' },
          signal,
        }),
      select: ({ Items }) => Items,
    }),

  /** The episode after the last one watched in each series under way, leaving out ones in progress. */
  nextUp: () =>
    queryOptions({
      queryKey: ['nextUp'],
      queryFn: ({ signal }) =>
        api('Shows/NextUp', itemList, {
          // When it was added tells a new episode of a series the user had caught up on.
          query: { userId: userId(), limit: MIXED_ROW_LIMIT, fields: `${CARD_FIELDS},DateCreated`, enableResumable: false },
          signal,
        }),
      select: ({ Items }) => Items,
    }),

  /**
   * The episodes watched last, for when each series was last watched: next up has no date of its own.
   * No artwork or fields, only the dates and series ids.
   */
  watchedEpisodes: () =>
    queryOptions({
      queryKey: ['watched'],
      queryFn: ({ signal }) =>
        api('Items', itemList, {
          query: {
            userId: userId(),
            recursive: true,
            includeItemTypes: 'Episode',
            filters: 'IsPlayed',
            sortBy: 'DatePlayed',
            sortOrder: 'Descending',
            limit: WATCHED_LIMIT,
            enableImages: false,
          },
          signal,
        }),
      select: ({ Items }) => Items,
    }),

  /** The user's favorite movies and series, all of them: home is the only place they are listed. */
  favorites: () =>
    queryOptions({
      queryKey: ['favorites'],
      queryFn: ({ signal }) =>
        api('Items', itemList, {
          query: {
            userId: userId(),
            filters: 'IsFavorite',
            recursive: true,
            includeItemTypes: TITLE_TYPES,
            sortBy: 'SortName',
            sortOrder: 'Ascending',
            fields: CARD_FIELDS,
          },
          signal,
        }),
      select: ({ Items }) => Items,
    }),

  /** One library's newest additions; new episodes of one series come grouped as the series. */
  latest: (parentId: string) =>
    queryOptions({
      queryKey: ['latest', parentId],
      queryFn: ({ signal }) =>
        api('Items/Latest', baseItem.array(), {
          query: { userId: userId(), parentId, limit: MIXED_ROW_LIMIT, fields: `${CARD_FIELDS},DateCreated,DateLastMediaAdded` },
          signal,
        }),
    }),

  /**
   * A random pick of a library's titles, unwatched ones first, topped up with watched ones so the row
   * is never empty. Kept for the session: reshuffling on every refetch would move cards under focus.
   */
  suggestions: (parentId: string) =>
    queryOptions({
      queryKey: ['suggestions', parentId],
      staleTime: Infinity,
      // One query sorted by watched state, not an unwatched and a watched query joined: Jellyfin merges a
      // series split over several folders in the first two, but the IsPlayed filter can let a second folder
      // through, so the joined row showed that series twice.
      queryFn: ({ signal }) =>
        api('Items', itemList, {
          query: {
            userId: userId(),
            parentId,
            recursive: true,
            includeItemTypes: TITLE_TYPES,
            sortBy: 'IsPlayed,Random',
            sortOrder: 'Ascending',
            limit: ROW_LIMIT,
            fields: CARD_FIELDS,
          },
          signal,
        }),
      select: ({ Items }) => Items,
    }),

  /** The collections (box sets) holding an item. Servers before Jellyfin 10.12 lack this and answer 404. */
  collections: (itemId: string) =>
    queryOptions({
      queryKey: ['collections', itemId],
      retry: false,
      queryFn: ({ signal }) => api(`Items/${itemId}/Collections`, itemList, { query: { userId: userId() }, signal }),
      select: ({ Items }) => Items,
    }),

  /** A collection's titles in release order. */
  collection: (collectionId: string) =>
    queryOptions({
      queryKey: ['collection', collectionId],
      queryFn: ({ signal }) =>
        api('Items', itemList, {
          query: { userId: userId(), parentId: collectionId, sortBy: 'PremiereDate,ProductionYear,SortName', sortOrder: 'Ascending', fields: CARD_FIELDS },
          signal,
        }),
      select: ({ Items }) => Items,
    }),

  item: (id: string) =>
    queryOptions({
      queryKey: ['item', id],
      queryFn: ({ signal }) => api(`Items/${id}`, baseItem, { query: { userId: userId() }, signal }),
    }),

  seasons: (seriesId: string) =>
    queryOptions({
      queryKey: ['seasons', seriesId],
      queryFn: ({ signal }) => api(`Shows/${seriesId}/Seasons`, itemList, { query: { userId: userId() }, signal }),
      select: ({ Items }) => Items,
    }),

  episodes: (seriesId: string, seasonId: string) =>
    queryOptions({
      queryKey: ['episodes', seriesId, seasonId],
      queryFn: ({ signal }) =>
        api(`Shows/${seriesId}/Episodes`, itemList, {
          query: { userId: userId(), seasonId, fields: CARD_FIELDS },
          signal,
        }),
      select: ({ Items }) => Items,
    }),

  /** The episode to start when pressing play on a series. */
  seriesNextUp: (seriesId: string) =>
    queryOptions({
      queryKey: ['nextUp', seriesId],
      queryFn: ({ signal }) =>
        api('Shows/NextUp', itemList, { query: { userId: userId(), seriesId, limit: 1, enableResumable: true }, signal }),
      select: ({ Items }) => Items[0] ?? null,
    }),

  library: (parentId: string, { sort, unplayed }: LibraryView) =>
    infiniteQueryOptions({
      queryKey: ['library', parentId, sort, unplayed],
      initialPageParam: 0,
      queryFn: ({ signal, pageParam }) =>
        api('Items', itemList, {
          query: {
            userId: userId(),
            parentId,
            recursive: true,
            includeItemTypes: TITLE_TYPES,
            ...SORT_PARAMS[sort],
            filters: unplayed ? 'IsUnplayed' : undefined,
            startIndex: pageParam * PAGE_SIZE,
            limit: PAGE_SIZE,
            fields: CARD_FIELDS,
          },
          signal,
        }),
      getNextPageParam: ({ Items }, _pages, lastPage) => (Items.length === PAGE_SIZE ? lastPage + 1 : undefined),
      select: ({ pages }) => pages.flatMap(({ Items }) => Items),
    }),

  search: (term: string) =>
    queryOptions({
      queryKey: ['search', term],
      queryFn: ({ signal }) =>
        api('Items', itemList, {
          query: {
            userId: userId(),
            searchTerm: term,
            recursive: true,
            includeItemTypes: `${TITLE_TYPES},Episode`,
            limit: 30,
            fields: CARD_FIELDS,
          },
          signal,
        }),
      select: ({ Items }) => Items,
      enabled: term.length >= 2,
    }),

  /** Intro/outro/recap markers in seconds, from the server or a segment plugin such as Intro Skipper. */
  segments: (itemId: string) =>
    queryOptions({
      queryKey: ['segments', itemId],
      staleTime: Infinity,
      queryFn: ({ signal }) => api(`MediaSegments/${itemId}`, z.object({ Items: z.array(segment) }), { signal }),
      select: ({ Items }): Segment[] =>
        Items.filter(({ Type }) => Type !== 'Unknown').map(({ Id, Type, StartTicks, EndTicks }) => ({
          id: Id,
          type: Type,
          start: StartTicks / TICKS_PER_SECOND,
          end: EndTicks / TICKS_PER_SECOND,
        })),
    }),

  /** The episodes before and after one, across season boundaries. */
  adjacentEpisodes: (seriesId: string, itemId: string) =>
    queryOptions({
      queryKey: ['adjacent', itemId],
      queryFn: ({ signal }) =>
        api(`Shows/${seriesId}/Episodes`, itemList, { query: { userId: userId(), adjacentTo: itemId, fields: CARD_FIELDS }, signal }),
      select: ({ Items }) => {
        const index = Items.findIndex(({ Id }) => Id === itemId);
        return { previous: index > 0 ? Items[index - 1] : undefined, next: index >= 0 ? Items[index + 1] : undefined };
      },
    }),
};

/** Marks an item watched or unwatched. On a series or season it applies to every episode in it. */
export function setPlayed(itemId: string, played: boolean) {
  return api(`UserPlayedItems/${itemId}`, z.unknown(), { method: played ? 'POST' : 'DELETE', query: { userId: userId() } });
}

/** The first key part of every query above whose items carry watched state or resume points. */
const PLAYED_STATE_KEYS = new Set<unknown>([
  'resume',
  'nextUp',
  'watched',
  'latest',
  'item',
  'seasons',
  'episodes',
  'adjacent',
  'library',
  'search',
  'favorites',
  'collection',
]);

/** Matches the queries to refetch once an item's watched state changes. */
export const carriesPlayedState = ({ queryKey }: { queryKey: QueryKey }) => PLAYED_STATE_KEYS.has(queryKey[0]);

/** Queries a refresh leaves alone: a stream in use, and the random picks kept for the session. */
const KEPT_KEYS = new Set<unknown>(['stream', 'suggestions']);

/** Matches every query worth refreshing once playback stops. */
export const refreshedAfterPlayback = ({ queryKey }: { queryKey: QueryKey }) => !KEPT_KEYS.has(queryKey[0]);

/** When something last arrived: a series' newest episode rather than the series itself. */
const addedAt = ({ DateLastMediaAdded, DateCreated }: BaseItem) => Date.parse(DateLastMediaAdded ?? DateCreated ?? '') || 0;

/**
 * Several libraries' newest additions as one list, newest first. Each list is already in that order,
 * so items without a date keep their place relative to the rest of their own library.
 */
export function newestFirst(lists: (BaseItem[] | undefined)[], limit = MIXED_ROW_LIMIT) {
  return lists
    .flatMap((list = []) => list.map((item, rank) => ({ item, rank, at: addedAt(item) })))
    .sort((a, b) => b.at - a.at || a.rank - b.rank)
    .slice(0, limit)
    .map(({ item }) => item);
}

/** Adds an item to, or removes it from, the user's favorites. */
export function setFavorite(itemId: string, favorite: boolean) {
  return api(`UserFavoriteItems/${itemId}`, z.unknown(), { method: favorite ? 'POST' : 'DELETE', query: { userId: userId() } });
}
