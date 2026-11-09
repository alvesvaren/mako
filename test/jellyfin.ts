import { http, type RequestHandler } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';

import { signIn } from '@/lib/session';

import { createMockJellyfin, type MockJellyfin } from '../scripts/mock-jellyfin/handler';

export const SERVER = 'https://jf.example.com';

/**
 * The mock Jellyfin server behind MSW for the tests in this file: a fresh library and watch
 * history per test, signed in as its user. Requests to any other host fail the test unless
 * `extra` handles them, such as a fake Seerr. Quick Connect requests approve themselves after
 * `approveAfterMs`, or when the test calls `mock.approveQuickConnect()`.
 */
export function setupMockJellyfin({ extra = [], approveAfterMs = 0 }: { extra?: RequestHandler[]; approveAfterMs?: number } = {}) {
  let mock: MockJellyfin = createMockJellyfin({ approveAfterMs });
  const sent: Request[] = [];
  const answered: string[] = [];
  const network = setupServer(http.all(`${SERVER}/*`, ({ request }) => mock.handle(request)), ...extra);
  network.events.on('request:start', ({ request }) => void sent.push(request.clone()));
  network.events.on('response:mocked', ({ request }) => void answered.push(request.url.slice(SERVER.length)));

  beforeAll(() => network.listen({ onUnhandledFrame: 'error' }));
  beforeEach(async () => {
    mock = createMockJellyfin({ approveAfterMs });
    sent.length = 0;
    answered.length = 0;
    await signIn({ server: SERVER, serverName: 'Mako Mock', token: mock.token, userId: mock.userId, userName: 'Mako Tester', deviceId: 'device1' });
  });
  afterEach(() => network.resetHandlers());
  afterAll(() => network.close());

  return {
    get mock() {
      return mock;
    },
    network,
    /** What crossed the edge, as `METHOD /path?query`, in order. */
    requests: () => sent.map(({ method, url }) => `${method} ${url.slice(SERVER.length)}`),
    /** Paths with query (`/Items/…?…`) the server has answered so far. */
    answered: () => [...answered],
    /** The catalog's entry with this name. */
    find: (name: string) => {
      const entry = [...mock.catalog.entries.values()].find((candidate) => candidate.Name === name);
      if (!entry) throw new Error(`No "${name}" in the mock library`);
      return entry;
    },
  };
}

/** Runs a query's fetch as React Query would, outside React; an infinite query yields its first page. */
export async function fetchQuery<T>(options: { queryFn?: unknown; select?: (data: never) => T; initialPageParam?: unknown }): Promise<T> {
  const { queryFn, select, initialPageParam } = options;
  if (typeof queryFn !== 'function') throw new Error('no queryFn');
  const data = await queryFn({ signal: new AbortController().signal, pageParam: initialPageParam, queryKey: [], meta: undefined });
  const shaped = initialPageParam === undefined ? data : { pages: [data], pageParams: [initialPageParam] };
  return select ? select(shaped as never) : (shaped as T);
}
