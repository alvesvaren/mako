import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import type { BaseItem } from '@/lib/jellyfin/api';
import { libraryQueries } from '@/lib/jellyfin/library';
import type { SeerrResult } from '@/lib/seerr';

import { PosterGrid } from './poster-grid';
import { SeerrRequestedGrid } from './seerr-row';

const seerrType: Partial<Record<string, SeerrResult['mediaType']>> = { movies: 'movie', tvshows: 'tv' };

/** A library's titles A–Z, then the requested ones still on their way into it. */
export function LibraryGrid({ library, header }: { library: BaseItem; header: React.ReactElement }) {
  const { data = [], isSuccess, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery(libraryQueries.library(library.Id));
  const mediaType = seerrType[library.CollectionType ?? ''];
  // Only once every page is in, so they land after the last title and never between pages.
  const requested = mediaType && isSuccess && !hasNextPage ? <SeerrRequestedGrid mediaType={mediaType} owned={data} /> : undefined;

  return (
    <PosterGrid
      items={data}
      header={header}
      footer={requested}
      onSelect={({ Id }) => router.push({ pathname: '/item/[id]', params: { id: Id } })}
      onEndReached={() => hasNextPage && !isFetchingNextPage && fetchNextPage()}
    />
  );
}
