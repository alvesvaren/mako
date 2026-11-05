import { libraryQueries, setFavorite } from '@/lib/jellyfin/library';
import { signIn } from '@/lib/session';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

const fetchMock = jest.fn<Promise<Response>, Parameters<typeof fetch>>();

beforeAll(() => signIn({ server: 'https://jf.example.com', serverName: 'Home', token: 'token', userId: 'user1', userName: 'alve', deviceId: 'device1' }));

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '{"Items":[]}' } as Response);
  globalThis.fetch = fetchMock as typeof fetch;
});

const sent = () => fetchMock.mock.calls.map(([url, init]) => `${init?.method} ${String(url)}`);

describe('favorites', () => {
  it('adds with POST and removes with DELETE, for the signed-in user', async () => {
    await setFavorite('movie1', true);
    await setFavorite('movie1', false);
    expect(sent()).toEqual([
      'POST https://jf.example.com/UserFavoriteItems/movie1?userId=user1',
      'DELETE https://jf.example.com/UserFavoriteItems/movie1?userId=user1',
    ]);
  });

  it('lists favorite movies and series from every library', async () => {
    const { queryFn } = libraryQueries.favorites();
    if (typeof queryFn !== 'function') throw new Error('no queryFn');
    await queryFn({ signal: new AbortController().signal } as Parameters<typeof queryFn>[0]);
    const [url] = sent();
    expect(url).toMatch(/^GET https:\/\/jf\.example\.com\/Items\?/);
    expect(url).toContain('filters=IsFavorite');
    expect(url).toContain('recursive=true');
    expect(url).toContain('includeItemTypes=Movie%2CSeries');
  });
});
