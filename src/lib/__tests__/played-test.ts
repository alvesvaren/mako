import { carriesPlayedState, libraryQueries, setPlayed } from '@/lib/jellyfin/library';
import { DEFAULT_VIEW } from '@/lib/library-view';
import { playbackQueries } from '@/lib/jellyfin/playback';
import { seerrQueries } from '@/lib/seerr';
import { signIn } from '@/lib/session';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

describe('setPlayed', () => {
  const fetchMock = jest.fn<Promise<Response>, Parameters<typeof fetch>>();

  beforeAll(() => signIn({ server: 'https://jf.example.com', serverName: 'Home', token: 'token', userId: 'user1', userName: 'me', deviceId: 'device1' }));

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '{"Played":true}' } as Response);
    globalThis.fetch = fetchMock as typeof fetch;
  });

  it('marks an item watched with a POST for the signed-in user', async () => {
    await setPlayed('item1', true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://jf.example.com/UserPlayedItems/item1?userId=user1');
    expect(init?.method).toBe('POST');
  });

  it('marks an item unwatched with a DELETE', async () => {
    await setPlayed('item1', false);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://jf.example.com/UserPlayedItems/item1?userId=user1');
    expect(init?.method).toBe('DELETE');
  });
});

describe('carriesPlayedState', () => {
  it('matches the lists and items that show watched marks or resume points', () => {
    const keys = [
      libraryQueries.resume(),
      libraryQueries.nextUp(),
      libraryQueries.seriesNextUp('series1'),
      libraryQueries.item('item1'),
      libraryQueries.seasons('series1'),
      libraryQueries.episodes('series1', 'season1'),
      libraryQueries.latest('lib1'),
      libraryQueries.favorites(),
      libraryQueries.library('lib1', DEFAULT_VIEW),
      libraryQueries.search('term'),
      libraryQueries.adjacentEpisodes('series1', 'item1'),
    ].map(({ queryKey }) => queryKey);
    expect(keys.filter((queryKey) => !carriesPlayedState({ queryKey }))).toEqual([]);
  });

  it('leaves streams and other services alone', () => {
    expect(carriesPlayedState({ queryKey: playbackQueries.stream('item1', 0).queryKey })).toBe(false);
    expect(carriesPlayedState({ queryKey: seerrQueries.connection().queryKey })).toBe(false);
    expect(carriesPlayedState({ queryKey: libraryQueries.views().queryKey })).toBe(false);
  });
});
