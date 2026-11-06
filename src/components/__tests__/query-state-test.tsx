// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Text } from 'react-native';

import { stringsFor } from '@/i18n';
import { HttpError } from '@/lib/jellyfin/api';
import { native } from '@test/native';

import { LoadFallback, loadState, type LoadState } from '../query-state';

const en = stringsFor('en');

type Query = Parameters<typeof loadState>[0][number];

/** A query in one of React Query's states: `status` from the data, `fetchStatus` from the fetch. */
function query(fetchStatus: Query['fetchStatus'], error?: unknown): Query {
  return { isError: error !== undefined, error: error ?? null, fetchStatus, refetch: vi.fn() };
}

const idle = () => query('idle');
const fetching = () => query('fetching');
const paused = () => query('paused');
const failed = (fetchStatus: Query['fetchStatus'] = 'idle', error: unknown = new HttpError(500, 'boom')) => query(fetchStatus, error);

describe('loadState', () => {
  describe('with content', () => {
    it('shows the content whatever else is going on', () => {
      for (const queries of [[fetching()], [failed()], [paused()], [failed('paused')], [failed('fetching'), paused(), idle()], []]) {
        expect(loadState(queries, true)).toEqual({ kind: 'content' });
      }
    });

    it('keeps stale content when a refetch fails', () => {
      expect(loadState([failed('idle')], true).kind).toBe('content');
    });

    it('keeps content while offline', () => {
      expect(loadState([paused()], true).kind).toBe('content');
    });
  });

  describe('without content', () => {
    it('shows loading while any query fetches, so empty never flashes before the data', () => {
      expect(loadState([fetching()], false).kind).toBe('loading');
      expect(loadState([idle(), fetching()], false).kind).toBe('loading');
    });

    it('shows progress while a failed query retries, rather than the old error', () => {
      expect(loadState([failed('fetching')], false).kind).toBe('loading');
      expect(loadState([failed('idle'), fetching()], false).kind).toBe('loading');
    });

    it('shows an error once nothing is fetching', () => {
      const error = new HttpError(404, 'gone');
      const state = loadState([idle(), failed('idle', error)], false);
      expect(state).toMatchObject({ kind: 'error', error });
    });

    it('reports the first error and retries every failed query', () => {
      const first = failed('idle', new Error('first'));
      const second = failed('idle', new Error('second'));
      const fine = idle();
      const state = loadState([fine, first, second], false);
      if (state.kind !== 'error') throw new Error(`expected error, got ${state.kind}`);
      expect(state.error).toBe(first.error);
      state.retry();
      expect(first.refetch).toHaveBeenCalledTimes(1);
      expect(second.refetch).toHaveBeenCalledTimes(1);
      expect(fine.refetch).not.toHaveBeenCalled();
    });

    it('prefers an error over another query paused offline, so the error view can explain both', () => {
      expect(loadState([failed('idle'), paused()], false).kind).toBe('error');
    });

    it('keeps the error of a failed query that is now waiting for the network', () => {
      expect(loadState([failed('paused')], false).kind).toBe('error');
    });

    it('reads a paused query as offline instead of a load that never ends', () => {
      expect(loadState([paused()], false).kind).toBe('offline');
      expect(loadState([idle(), paused()], false).kind).toBe('offline');
    });

    it('is empty only when everything settled without error', () => {
      expect(loadState([idle(), idle()], false).kind).toBe('empty');
      expect(loadState([], false).kind).toBe('empty');
    });
  });
});

describe('LoadFallback', () => {
  beforeEach(() => {
    native().connected = true;
  });

  const empty = <Text>Nothing here</Text>;
  const show = (state: LoadState) => render(<LoadFallback state={state} empty={empty} />);

  /** Which of the fallback views is on screen; exactly one should be, or none for content. */
  function shown() {
    const views = {
      loading: screen.queryByLabelText(en.common.loading),
      offline: screen.queryByText(en.states.offlineTitle),
      error: screen.queryByText(en.states.unreachableTitle),
      empty: screen.queryByText('Nothing here'),
    };
    return Object.entries(views)
      .filter(([, element]) => element)
      .map(([kind]) => kind);
  }

  it('renders nothing for content', () => {
    const { container } = show({ kind: 'content' });
    expect(shown()).toEqual([]);
    expect(container.innerHTML).toBe('');
  });

  it.each(['loading', 'offline', 'empty'] as const)('renders only the %s view', (kind) => {
    show({ kind });
    expect(shown()).toEqual([kind]);
  });

  it('renders only the error view, with a retry', () => {
    const retry = vi.fn();
    show({ kind: 'error', error: new HttpError(503, 'down'), retry });
    expect(shown()).toEqual(['error']);
    expect(screen.getByText(en.common.retry)).toBeTruthy();
  });

  it('turns an error into the offline view when the network drops, without a retry', () => {
    native().connected = false;
    show({ kind: 'error', error: new HttpError(503, 'down'), retry: vi.fn() });
    expect(shown()).toEqual(['offline']);
    expect(screen.queryByText(en.common.retry)).toBeNull();
  });
});
