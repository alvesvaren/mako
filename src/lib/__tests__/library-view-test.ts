import * as SecureStore from 'expo-secure-store';

import { libraryQueries } from '@/lib/jellyfin/library';
import { DEFAULT_VIEW, libraryViewQueries, saveLibraryView, type LibraryView } from '@/lib/library-view';
import { signIn } from '@/lib/session';

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    store,
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => void store.set(key, value)),
    deleteItemAsync: jest.fn(async (key: string) => void store.delete(key)),
  };
});

const store = (SecureStore as unknown as { store: Map<string, string> }).store;

async function storedView(libraryId: string) {
  const { queryFn } = libraryViewQueries.library(libraryId);
  if (typeof queryFn !== 'function') throw new Error('no queryFn');
  return (queryFn as () => Promise<LibraryView>)();
}

describe('library view memory', () => {
  beforeEach(() => store.clear());

  it('opens a library in the default view', async () => {
    expect(await storedView('movies')).toEqual(DEFAULT_VIEW);
  });

  it('remembers a view per library', async () => {
    await saveLibraryView('movies', { sort: 'added', unplayed: true });
    expect(await storedView('movies')).toEqual({ sort: 'added', unplayed: true });
    expect(await storedView('shows')).toEqual(DEFAULT_VIEW);
  });

  it('forgets the stored view on going back to the default', async () => {
    await saveLibraryView('movies', { sort: 'year', unplayed: false });
    await saveLibraryView('movies', DEFAULT_VIEW);
    expect(store.size).toBe(0);
  });

  it('falls back to the default for a corrupt or outdated value', async () => {
    store.set('mako.libraryView.movies', '{not json');
    expect(await storedView('movies')).toEqual(DEFAULT_VIEW);
    store.set('mako.libraryView.movies', JSON.stringify({ sort: 'rating', unplayed: true }));
    expect(await storedView('movies')).toEqual(DEFAULT_VIEW);
  });
});

describe('library request', () => {
  const fetchMock = jest.fn<Promise<Response>, Parameters<typeof fetch>>();

  beforeAll(() => signIn({ server: 'https://jf', serverName: 'Jellyfin', token: 'token', userId: 'user', userName: 'me', deviceId: 'device1' }));

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '{"Items":[]}' } as Response);
    globalThis.fetch = fetchMock as typeof fetch;
  });

  /** The order and filter parameters of the first page's request. */
  async function paramsFor(view: LibraryView) {
    const { queryFn } = libraryQueries.library('lib', view);
    if (typeof queryFn !== 'function') throw new Error('no queryFn');
    await (queryFn as (context: unknown) => Promise<unknown>)({ signal: new AbortController().signal, pageParam: 0 });
    const params = new URLSearchParams(String(fetchMock.mock.calls[0][0]).split('?')[1]);
    return { sortBy: params.get('sortBy'), sortOrder: params.get('sortOrder'), filters: params.get('filters') };
  }

  it('lists A–Z with everything by default', async () => {
    expect(await paramsFor(DEFAULT_VIEW)).toEqual({ sortBy: 'SortName', sortOrder: 'Ascending', filters: null });
  });

  it('lists the newest additions and releases first, A–Z among equals', async () => {
    expect(await paramsFor({ sort: 'added', unplayed: false })).toEqual({
      sortBy: 'DateCreated,SortName',
      sortOrder: 'Descending,Ascending',
      filters: null,
    });
    fetchMock.mockClear();
    expect(await paramsFor({ sort: 'year', unplayed: false })).toEqual({
      sortBy: 'ProductionYear,PremiereDate,SortName',
      sortOrder: 'Descending,Descending,Ascending',
      filters: null,
    });
  });

  it('asks only for unwatched titles when they are filtered', async () => {
    expect(await paramsFor({ sort: 'name', unplayed: true })).toMatchObject({ filters: 'IsUnplayed' });
  });

  it('caches each view apart', () => {
    const keys = [DEFAULT_VIEW, { sort: 'added', unplayed: false }, { sort: 'name', unplayed: true }] as const;
    const hashes = keys.map((view) => JSON.stringify(libraryQueries.library('lib', view).queryKey));
    expect(new Set(hashes).size).toBe(3);
  });
});
