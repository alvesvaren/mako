import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { t } from '@/i18n';
import type { BaseItem } from '@/lib/jellyfin/api';
import { libraryQueries } from '@/lib/jellyfin/library';
import { isDefaultView } from '@/lib/library-view';
import type { SeerrResult } from '@/lib/seerr';
import { useSession } from '@/lib/session';

import { useLibraryView } from './library-menu';
import { LoadingState } from './loading-state';
import { PosterGrid } from './poster-grid';
import { LoadFallback, loadState } from './query-state';
import { useRequestedCells } from './seerr-row';
import { EmptyState, ErrorState } from './state-view';

const seerrType: Partial<Record<string, SeerrResult['mediaType']>> = { movies: 'movie', tvshows: 'tv' };

/**
 * A library's titles in its remembered order, A–Z by default. In that default view, the requested
 * titles still on their way into it follow, styled apart. Other views leave them out: they would trail
 * the newest or unwatched titles out of order, and none of them is in the library to watch yet.
 */
export function LibraryGrid({ library, header }: { library: BaseItem; header: React.ReactElement }) {
  const { query: stored, view } = useLibraryView(library.Id);
  // Waits for the stored view so a library opens in it straight away, not after a default load. The
  // previous view's titles stay up while another one loads, so the grid does not blank in between.
  const query = useInfiniteQuery({ ...libraryQueries.library(library.Id, view), enabled: stored.isSuccess, placeholderData: keepPreviousData });
  const { data = [], isSuccess, isPlaceholderData, fetchNextPage, hasNextPage, isFetchingNextPage } = query;
  // Only once every page is in, so they land after the last title and never between pages.
  const complete = isSuccess && !isPlaceholderData && !hasNextPage;
  const requested = useRequestedCells(complete && isDefaultView(view) ? seerrType[library.CollectionType ?? ''] : undefined, data);
  const state = loadState([stored, query], data.length > 0 || requested.length > 0);
  const name = library.Name ?? '';

  return (
    <PosterGrid
      items={data}
      header={header}
      trailing={requested}
      onSelect={({ Id }) => router.push({ pathname: '/item/[id]', params: { id: Id } })}
      onEndReached={() => hasNextPage && !isFetchingNextPage && !isPlaceholderData && fetchNextPage()}
      empty={
        <LoadFallback
          state={state}
          empty={
            view.unplayed ? (
              <EmptyState icon="checkmark-done-outline" title={t.home.allWatchedTitle} message={t.home.allWatchedMessage(name)} fill />
            ) : (
              <EmptyState icon="file-tray-outline" title={t.home.libraryEmptyTitle} message={t.home.libraryEmptyMessage(name)} fill />
            )
          }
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
