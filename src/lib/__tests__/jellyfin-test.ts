import { describe, expect, it } from 'vitest';
import { authorization, buildUrl, episodeLabel, resumeSeconds, TICKS_PER_SECOND, type BaseItem } from '@/lib/jellyfin/api';
import { quickConnectUrl } from '@/lib/jellyfin/auth';
import { libraryQueries } from '@/lib/jellyfin/library';

const item = (fields: Partial<BaseItem> = {}): BaseItem => ({ Id: 'id', Type: 'Episode', ...fields });

describe('buildUrl', () => {
  it('joins server and path with exactly one slash', () => {
    expect(buildUrl('https://jf.example.com', 'Items')).toBe('https://jf.example.com/Items');
    expect(buildUrl('https://jf.example.com//', '/Items')).toBe('https://jf.example.com/Items');
    expect(buildUrl('https://example.com/jellyfin/', 'Users/Me')).toBe('https://example.com/jellyfin/Users/Me');
  });

  it('encodes query values and leaves out undefined ones', () => {
    expect(buildUrl('https://jf', 'Search', { term: 'tom & jerry', limit: 10, played: false, skip: undefined })).toBe(
      'https://jf/Search?term=tom%20%26%20jerry&limit=10&played=false',
    );
  });

  it('keeps 0 and empty strings, which are values', () => {
    expect(buildUrl('https://jf', 'x', { start: 0, name: '' })).toBe('https://jf/x?start=0&name=');
  });

  it('adds no question mark without parameters', () => {
    expect(buildUrl('https://jf', 'x', { a: undefined })).toBe('https://jf/x');
  });
});

describe('authorization', () => {
  it('names the client, and the token only when there is one', () => {
    expect(authorization()).toMatch(/^MediaBrowser Client="Mako", Device="Android%20TV", DeviceId="[^"]*", Version="[^"]+"$/);
    expect(authorization('abc123')).toMatch(/, Token="abc123"$/);
  });

  it('encodes values so quotes cannot break the header', () => {
    expect(authorization('a"b')).toContain('Token="a%22b"');
  });
});

describe('resumeSeconds', () => {
  it('resumes from the saved position, in whole seconds', () => {
    expect(resumeSeconds(item({ UserData: { PlaybackPositionTicks: 95.7 * TICKS_PER_SECOND } }))).toBe(95);
  });

  it('resumes a rewatch of a played item from its position', () => {
    expect(resumeSeconds(item({ UserData: { Played: true, PlaybackPositionTicks: 600 * TICKS_PER_SECOND } }))).toBe(600);
  });

  it('starts a played item without a position from the beginning', () => {
    expect(resumeSeconds(item({ UserData: { Played: true, PlaybackPositionTicks: 0 } }))).toBe(0);
  });

  it('starts from the beginning without user data', () => {
    expect(resumeSeconds(item())).toBe(0);
    expect(resumeSeconds(item({ UserData: null }))).toBe(0);
    expect(resumeSeconds(item({ UserData: { PlaybackPositionTicks: null } }))).toBe(0);
  });
});

describe('episodeLabel', () => {
  it('labels an episode by season and number', () => {
    expect(episodeLabel(item({ ParentIndexNumber: 2, IndexNumber: 5 }))).toBe('S2:E5');
  });

  it('keeps specials in season 0 and episode 0', () => {
    expect(episodeLabel(item({ ParentIndexNumber: 0, IndexNumber: 0 }))).toBe('S0:E0');
  });

  it('assumes season 1 when the season is unknown', () => {
    expect(episodeLabel(item({ IndexNumber: 3 }))).toBe('S1:E3');
  });

  it('has no label without an episode number', () => {
    expect(episodeLabel(item({ ParentIndexNumber: 1 }))).toBeUndefined();
    expect(episodeLabel(item({ IndexNumber: null }))).toBeUndefined();
  });
});

describe('library selectors', () => {
  it('keeps the libraries that hold video, mixed ones included', () => {
    const { select } = libraryQueries.views();
    const types = ['movies', 'tvshows', 'homevideos', 'musicvideos', undefined, 'music', 'books', 'photos', 'playlists', 'livetv', 'boxsets'];
    const views = types.map((CollectionType) => item({ Id: CollectionType ?? 'mixed', CollectionType }));
    expect(select?.({ Items: views }).map(({ Id }) => Id)).toEqual(['movies', 'tvshows', 'homevideos', 'musicvideos', 'mixed']);
  });

  it('turns segments into seconds and drops ones of unknown type', () => {
    const { select } = libraryQueries.segments('x');
    const segments = select?.({
      Items: [
        { Id: 'a', Type: 'Intro', StartTicks: 10 * TICKS_PER_SECOND, EndTicks: 85.5 * TICKS_PER_SECOND },
        { Id: 'b', Type: 'Unknown', StartTicks: 0, EndTicks: 1 },
      ],
    });
    expect(segments).toEqual([{ id: 'a', type: 'Intro', start: 10, end: 85.5 }]);
  });

  describe('adjacent episodes', () => {
    const select = (ids: string[], current = 'b') => libraryQueries.adjacentEpisodes('series', current).select?.({ Items: ids.map((Id) => item({ Id })) });
    const ids = (adjacent: ReturnType<typeof select>) => ({ previous: adjacent?.previous?.Id, next: adjacent?.next?.Id });

    it('finds the episodes on either side', () => {
      expect(ids(select(['a', 'b', 'c']))).toEqual({ previous: 'a', next: 'c' });
    });

    it('has no previous for the first episode and no next for the last', () => {
      expect(ids(select(['b', 'c']))).toEqual({ previous: undefined, next: 'c' });
      expect(ids(select(['a', 'b']))).toEqual({ previous: 'a', next: undefined });
      expect(ids(select(['b']))).toEqual({ previous: undefined, next: undefined });
    });

    it('offers nothing when the current episode is not in the list', () => {
      expect(ids(select(['a', 'c']))).toEqual({ previous: undefined, next: undefined });
    });
  });
});

describe('quickConnectUrl', () => {
  it('opens the server’s web client on Quick Connect with the code filled in', () => {
    expect(quickConnectUrl('https://jf.example.com', '123456')).toBe('https://jf.example.com/web/#/quickconnect?code=123456');
  });

  it('keeps a server living under a path', () => {
    expect(quickConnectUrl('https://example.com/jellyfin/', '042001')).toBe('https://example.com/jellyfin/web/#/quickconnect?code=042001');
  });
});
