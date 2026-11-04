import type { FetchStatus } from '@tanstack/react-query';

import { describeProblem } from '@/lib/errors';
import { useSession } from '@/lib/session';

import { LoadingState } from './loading-state';
import { ErrorState, StateView } from './state-view';

type QueryLike = { isError: boolean; error: unknown; fetchStatus: FetchStatus; refetch: () => unknown };

export type LoadState =
  | { kind: 'content' }
  | { kind: 'loading' }
  | { kind: 'offline' }
  | { kind: 'empty' }
  | { kind: 'error'; error: unknown; retry: () => void };

/**
 * What a screen shows for the queries that feed it, so it is only ever one thing at a time.
 * Content wins over everything: a failed refetch never hides what already loaded. A fetch in flight
 * wins over an error, so a retry shows progress. Paused queries mean React Query is waiting for the
 * network, which reads as offline rather than as a load that never ends.
 */
export function loadState(queries: QueryLike[], hasContent: boolean): LoadState {
  if (hasContent) return { kind: 'content' };
  if (queries.some(({ fetchStatus }) => fetchStatus === 'fetching')) return { kind: 'loading' };
  const failed = queries.filter(({ isError }) => isError);
  if (failed.length) return { kind: 'error', error: failed[0].error, retry: () => failed.forEach(({ refetch }) => refetch()) };
  if (queries.some(({ fetchStatus }) => fetchStatus === 'paused')) return { kind: 'offline' };
  return { kind: 'empty' };
}

type LoadFallbackProps = {
  state: LoadState;
  /** Shown once everything has loaded and there is nothing. */
  empty: React.ReactElement;
  fill?: boolean;
};

/** The loading, offline, error or empty view for a `loadState`; nothing while there is content. */
export function LoadFallback({ state, empty, fill = true }: LoadFallbackProps) {
  const server = useSession()?.server;
  switch (state.kind) {
    case 'content':
      return null;
    case 'loading':
      return <LoadingState fill={fill} />;
    case 'offline':
      return <StateView {...describeProblem('offline')} fill={fill} />;
    case 'error':
      return <ErrorState error={state.error} onRetry={state.retry} server={server} fill={fill} />;
    case 'empty':
      return empty;
  }
}
