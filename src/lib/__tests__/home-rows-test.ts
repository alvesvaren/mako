import type { BaseItem } from '@/lib/jellyfin/api';
import { carriesPlayedState, libraryQueries, newestFirst, refreshedAfterPlayback } from '@/lib/jellyfin/library';
import { signIn } from '@/lib/session';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

const fetchMock = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
const respond = (items: BaseItem[]) => ({ ok: true, status: 200, text: async () => JSON.stringify({ Items: items }) }) as Response;

beforeAll(() => signIn({ server: 'https://jf.example.com', serverName: 'Home', token: 'token', userId: 'user1', userName: 'alve', deviceId: 'device1' }));

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(respond([]));
  globalThis.fetch = fetchMock as typeof fetch;
});

const urls = () => fetchMock.mock.calls.map(([url]) => String(url));
const titles = (count: number, prefix: string) => Array.from({ length: count }, (_, index): BaseItem => ({ Id: `${prefix}${index}`, Type: 'Movie' }));

async function run<T>(options: { queryFn?: unknown }): Promise<T> {
  const { queryFn } = options;
  if (typeof queryFn !== 'function') throw new Error('no queryFn');
  return queryFn({ signal: new AbortController().signal });
}

describe('newestFirst', () => {
  const added = (Id: string, date?: string, folderDate?: string): BaseItem => ({ Id, Type: 'Movie', DateCreated: date, DateLastMediaAdded: folderDate });

  it('merges libraries by when each item arrived', () => {
    const movies = [added('m2', '2026-11-04'), added('m1', '2026-10-01')];
    const shows = [added('s1', '2025-01-01', '2026-11-05'), added('s2', '2026-10-20')];
    expect(newestFirst([movies, shows]).map(({ Id }) => Id)).toEqual(['s1', 'm2', 's2', 'm1']);
  });

  it('dates a series by its newest episode rather than when the series was added', () => {
    const merged = newestFirst([[added('old-series', '2020-01-01', '2026-11-06')], [added('movie', '2026-11-01')]]);
    expect(merged[0].Id).toBe('old-series');
  });

  it('keeps each library’s own order for items without dates, and skips libraries still loading', () => {
    expect(newestFirst([[added('a'), added('b')], undefined, [added('c')]]).map(({ Id }) => Id)).toEqual(['a', 'c', 'b']);
  });

  it('stops at the limit', () => {
    expect(newestFirst([titles(20, 'a'), titles(20, 'b')], 24)).toHaveLength(24);
  });
});

describe('library suggestions', () => {
  it('picks unwatched titles at random from the library', async () => {
    fetchMock.mockResolvedValueOnce(respond(titles(16, 'u')));
    const items = await run<BaseItem[]>(libraryQueries.suggestions('lib1'));
    expect(items).toHaveLength(16);
    expect(urls()).toHaveLength(1);
    expect(urls()[0]).toContain('parentId=lib1');
    expect(urls()[0]).toContain('filters=IsUnplayed');
    expect(urls()[0]).toContain('sortBy=Random');
  });

  it('tops up with watched titles after the unwatched ones', async () => {
    fetchMock.mockResolvedValueOnce(respond(titles(3, 'u'))).mockResolvedValueOnce(respond(titles(13, 'w')));
    const items = await run<BaseItem[]>(libraryQueries.suggestions('lib1'));
    expect(items.map(({ Id }) => Id).slice(0, 4)).toEqual(['u0', 'u1', 'u2', 'w0']);
    expect(urls()[1]).toContain('filters=IsPlayed');
    expect(urls()[1]).toContain('limit=13');
  });

  it('fills the row from watched titles when everything is watched', async () => {
    fetchMock.mockResolvedValueOnce(respond([])).mockResolvedValueOnce(respond(titles(16, 'w')));
    expect(await run<BaseItem[]>(libraryQueries.suggestions('lib1'))).toHaveLength(16);
  });

  it('is kept when playback ends or an item is marked watched, unlike rows tracking watched state', () => {
    const { queryKey } = libraryQueries.suggestions('lib1');
    expect(refreshedAfterPlayback({ queryKey })).toBe(false);
    expect(carriesPlayedState({ queryKey })).toBe(false);
    expect(refreshedAfterPlayback({ queryKey: libraryQueries.latest('lib1').queryKey })).toBe(true);
    expect(refreshedAfterPlayback({ queryKey: ['stream', 'item1'] })).toBe(false);
  });
});

describe('collections', () => {
  it('asks the server which collections hold an item', async () => {
    await run(libraryQueries.collections('movie1'));
    expect(urls()).toEqual(['https://jf.example.com/Items/movie1/Collections?userId=user1']);
  });

  it('lists a collection in release order', async () => {
    await run(libraryQueries.collection('set1'));
    expect(urls()[0]).toContain('parentId=set1');
    expect(urls()[0]).toContain('sortBy=PremiereDate%2CProductionYear%2CSortName');
  });

  it('refreshes a collection’s watched marks along with the rest', () => {
    expect(carriesPlayedState({ queryKey: libraryQueries.collection('set1').queryKey })).toBe(true);
  });
});
