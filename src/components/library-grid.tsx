import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { t } from '@/i18n';
import type { BaseItem } from '@/lib/jellyfin/api';
import { libraryQueries } from '@/lib/jellyfin/library';
import type { SeerrResult } from '@/lib/seerr';
import { useSession } from '@/lib/session';

import { LoadingState } from './loading-state';
import { PosterGrid } from './poster-grid';
import { LoadFallback, loadState } from './query-state';
import { useRequestedCells } from './seerr-row';
import { EmptyState, ErrorState } from './state-view';

const seerrType: Partial<Record<string, SeerrResult['mediaType']>> = { movies: 'movie', tvshows: 'tv' };

/** A library's titles A–Z, then the requested ones still on their way into it, styled apart. */
export function LibraryGrid({ library, header }: { library: BaseItem; header: React.ReactElement }) {
  const query = useInfiniteQuery(libraryQueries.library(library.Id));
  const { data = [], isSuccess, fetchNextPage, hasNextPage, isFetchingNextPage } = query;
  // Only once every page is in, so they land after the last title and never between pages.
  const requested = useRequestedCells(isSuccess && !hasNextPage ? seerrType[library.CollectionType ?? ''] : undefined, data);
  const state = loadState([query], data.length > 0 || requested.length > 0);

  return (
    <PosterGrid
      items={data}
      header={header}
      trailing={requested}
      onSelect={({ Id }) => router.push({ pathname: '/item/[id]', params: { id: Id } })}
      onEndReached={() => hasNextPage && !isFetchingNextPage && fetchNextPage()}
      empty={
        <LoadFallback
          state={state}
          empty={<EmptyState icon="file-tray-outline" title={t.home.libraryEmptyTitle} message={t.home.libraryEmptyMessage(library.Name ?? '')} fill />}
        />
      }
      footer={state.kind === 'content' ? <GridFooter query={query} /> : undefined}
    />
  );
}

type GridFooterProps = {
  query: {
    isFetchingNextPage: boolean;
    isFetchNextPageError: boolean;
    isError: boolean;
    error: unknown;
    fetchNextPage: () => unknown;
    refetch: () => unknown;
  };
};

/**
 * Below the titles already shown: the next page loading, or why it or a refresh failed. The loaded
 * titles stay, so a failure here never replaces them.
 */
function GridFooter({ query: { isFetchingNextPage, isFetchNextPageError, isError, error, fetchNextPage, refetch } }: GridFooterProps) {
  const server = useSession()?.server;
  if (isFetchingNextPage) return <LoadingState fill={false} />;
  if (!isError) return null;
  return <ErrorState error={error} server={server} onRetry={() => (isFetchNextPageError ? fetchNextPage() : refetch())} fill={false} />;
}
