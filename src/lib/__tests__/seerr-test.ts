import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { localeTag, t } from '@/i18n';
import { HttpError } from '@/lib/jellyfin/api';
import {
  daysUntil,
  downloadProgress,
  formatAirDay,
  MediaStatus,
  missingSeasons,
  nextEpisode,
  pendingEpisodes,
  requestableSeasons,
  sameSeasons,
  seasonEntries,
  seasonState,
  seasonsToRequest,
  seerrQueries,
  statusLabel,
  stillUrl,
  unlistedSeasons,
  upcomingLabel,
  withdrawable,
  type MediaInfo,
  type SeasonEntry,
  type SeerrUser,
} from '@/lib/seerr';

/** Seerr's MediaRequestStatus, spelled out so the fixtures read like Seerr's own data. */
const Request = { Pending: 1, Approved: 2, Declined: 3, Failed: 4, Completed: 5 } as const;

type RequestFixture = NonNullable<MediaInfo['requests']>[number];

/** A request; `seasons` as bare numbers take the request's own status. */
function request(overrides: Omit<Partial<RequestFixture>, 'seasons'> & { seasons?: (number | { seasonNumber: number; status: number })[] | null } = {}): RequestFixture {
  const { seasons, ...rest } = overrides;
  const status = rest.status ?? Request.Pending;
  return {
    id: 1,
    status,
    requestedBy: { id: 10 },
    is4k: false,
    seasons: seasons?.map((season) => (typeof season === 'number' ? { seasonNumber: season, status } : season)),
    ...rest,
  };
}

const media = (seasons: [number, number][], requests: RequestFixture[] = []) => ({
  seasons: seasons.map(([seasonNumber, status]) => ({ seasonNumber, status })),
  requests,
});

describe('seasonState', () => {
  it('reads the library status of a season', () => {
    const info = media([
      [1, MediaStatus.Available],
      [2, MediaStatus.PartiallyAvailable],
      [3, MediaStatus.Processing],
      [4, MediaStatus.Pending],
      [5, MediaStatus.Blocklisted],
    ]);
    expect([1, 2, 3, 4, 5].map((n) => seasonState(n, info))).toEqual(['available', 'partial', 'processing', 'requested', 'blocked']);
  });

  it('treats a season Seerr has never tracked as missing', () => {
    expect(seasonState(3, media([[1, MediaStatus.Available]]))).toBe('missing');
    expect(seasonState(1, {})).toBe('missing');
    expect(seasonState(1, { seasons: null, requests: null })).toBe('missing');
  });

  it('lets a deleted season be requested again', () => {
    expect(seasonState(1, media([[1, MediaStatus.Deleted]]))).toBe('missing');
  });

  describe('when the library status and an open request overlap', () => {
    it('shows what is in the library over the request that asked for it', () => {
      const open = [request({ seasons: [1, 2] })];
      expect(seasonState(1, media([[1, MediaStatus.Available]], open))).toBe('available');
      expect(seasonState(2, media([[2, MediaStatus.PartiallyAvailable]], open))).toBe('partial');
    });

    it('keeps a blocklisted season blocked even with a request on it', () => {
      expect(seasonState(1, media([[1, MediaStatus.Blocklisted]], [request({ seasons: [1] })]))).toBe('blocked');
    });

    it('holds a season with a pending request before Seerr gives it a status', () => {
      expect(seasonState(2, media([[1, MediaStatus.Available]], [request({ seasons: [2] })]))).toBe('requested');
    });

    it('holds a deleted season again once it is requested anew', () => {
      expect(seasonState(1, media([[1, MediaStatus.Deleted]], [request({ seasons: [1] })]))).toBe('requested');
    });

    it('calls an approved request on its way', () => {
      expect(seasonState(2, media([], [request({ status: Request.Approved, seasons: [2] })]))).toBe('processing');
    });

    it('calls a season approved by itself on its way while the request is still pending', () => {
      const partlyApproved = request({
        status: Request.Pending,
        seasons: [
          { seasonNumber: 1, status: Request.Approved },
          { seasonNumber: 2, status: Request.Pending },
        ],
      });
      expect(seasonState(1, media([], [partlyApproved]))).toBe('processing');
      expect(seasonState(2, media([], [partlyApproved]))).toBe('requested');
    });

    it('prefers approved when one request is pending and another approved for the same season', () => {
      const requests = [request({ id: 1, seasons: [3] }), request({ id: 2, status: Request.Approved, seasons: [3] })];
      expect(seasonState(3, media([], requests))).toBe('processing');
    });

    it('only holds the seasons a request names', () => {
      expect(seasonState(3, media([], [request({ seasons: [1, 2] })]))).toBe('missing');
    });
  });

  it('frees seasons of declined and completed requests', () => {
    expect(seasonState(1, media([], [request({ status: Request.Declined, seasons: [1] })]))).toBe('missing');
    expect(seasonState(1, media([], [request({ status: Request.Completed, seasons: [1] })]))).toBe('missing');
  });

  it('keeps a failed request holding its seasons, as Seerr refuses to request them again', () => {
    expect(seasonState(1, media([], [request({ status: Request.Failed, seasons: [1] })]))).not.toBe('missing');
  });

  it('ignores 4K requests, which do not hold the regular season', () => {
    expect(seasonState(1, media([], [request({ is4k: true, seasons: [1] })]))).toBe('missing');
    expect(seasonState(1, media([], [request({ is4k: null, seasons: [1] })]))).toBe('requested');
  });

  it('ignores a request without seasons, such as a movie request', () => {
    expect(seasonState(1, media([], [request({ seasons: undefined })]))).toBe('missing');
    expect(seasonState(1, { requests: [{ ...request(), seasons: null }] })).toBe('missing');
  });
});

describe('seasonEntries', () => {
  const tmdb = (...numbers: number[]) => numbers.map((seasonNumber) => ({ seasonNumber, name: `Season ${seasonNumber}`, episodeCount: 8 }));

  it('sorts seasons and leaves out specials when there are regular seasons', () => {
    const entries = seasonEntries({ seasons: tmdb(2, 0, 1), mediaInfo: null });
    expect(entries.map(({ seasonNumber }) => seasonNumber)).toEqual([1, 2]);
  });

  it('keeps specials when they are all a series has', () => {
    expect(seasonEntries({ seasons: tmdb(0), mediaInfo: undefined }).map(({ seasonNumber }) => seasonNumber)).toEqual([0]);
  });

  it('is empty without TMDB seasons, whatever Seerr knows', () => {
    expect(seasonEntries({ seasons: null, mediaInfo: { id: 1, status: MediaStatus.Available, seasons: [{ seasonNumber: 1, status: MediaStatus.Available }] } })).toEqual([]);
    expect(seasonEntries({ seasons: [], mediaInfo: null })).toEqual([]);
  });

  it('gives every season a state from the title’s Seerr record', () => {
    const entries = seasonEntries({
      seasons: tmdb(1, 2, 3),
      mediaInfo: {
        id: 1,
        status: MediaStatus.PartiallyAvailable,
        seasons: [{ seasonNumber: 1, status: MediaStatus.Available }],
        requests: [request({ seasons: [2] })],
      },
    });
    expect(entries.map(({ state }) => state)).toEqual(['available', 'requested', 'missing']);
    expect(entries[0]).toMatchObject({ name: 'Season 1', episodeCount: 8 });
  });

  it('does not change the order of the seasons it is given', () => {
    const seasons = tmdb(2, 1);
    seasonEntries({ seasons, mediaInfo: null });
    expect(seasons.map(({ seasonNumber }) => seasonNumber)).toEqual([2, 1]);
  });
});

describe('picking seasons to request', () => {
  const entry = (seasonNumber: number, state: SeasonEntry['state'], episodeCount: number | null = 10): SeasonEntry => ({ seasonNumber, state, episodeCount });
  const entries = [
    entry(1, 'available'),
    entry(2, 'requested'),
    entry(3, 'missing'),
    entry(4, 'missing', null),
    entry(5, 'missing', 0),
    entry(6, 'blocked'),
    entry(7, 'processing'),
    entry(8, 'partial'),
  ];

  it('offers only missing seasons, unaired ones included', () => {
    expect(requestableSeasons(entries).map(({ seasonNumber }) => seasonNumber)).toEqual([3, 4, 5]);
  });

  it('counts seasons without an episode count but leaves out announced ones without episodes', () => {
    expect(missingSeasons(entries).map(({ seasonNumber }) => seasonNumber)).toEqual([3, 4]);
  });

  it('requests every missing season when nothing is picked', () => {
    expect(seasonsToRequest(entries, new Set())).toEqual([3, 4]);
  });

  it('requests just the picked seasons, an unaired one included', () => {
    expect(seasonsToRequest(entries, new Set([4]))).toEqual([4]);
    expect(seasonsToRequest(entries, new Set([5]))).toEqual([5]);
    expect(seasonsToRequest(entries, new Set([5, 3]))).toEqual([3, 5]);
  });

  it('drops picked seasons that are no longer requestable, such as after a refetch', () => {
    expect(seasonsToRequest(entries, new Set([1, 3]))).toEqual([3]);
  });

  it('falls back to the missing seasons when none of the picked ones can be requested any more', () => {
    expect(seasonsToRequest(entries, new Set([2, 7]))).toEqual([3, 4]);
  });

  it('requests nothing when nothing is missing', () => {
    const complete = [entry(1, 'available'), entry(2, 'requested')];
    expect(seasonsToRequest(complete, new Set())).toEqual([]);
    expect(seasonsToRequest(complete, new Set([1]))).toEqual([]);
    expect(seasonsToRequest([entry(1, 'missing', 0)], new Set())).toEqual([]);
  });
});

describe('statusLabel', () => {
  it('labels the statuses worth showing', () => {
    for (const status of [MediaStatus.Pending, MediaStatus.Processing, MediaStatus.PartiallyAvailable, MediaStatus.Available, MediaStatus.Blocklisted]) {
      expect(statusLabel[status]).toEqual(expect.any(String));
    }
  });

  it('has no label for an unknown or deleted title, which can be requested', () => {
    expect(statusLabel[MediaStatus.Unknown]).toBeUndefined();
    expect(statusLabel[MediaStatus.Deleted]).toBeUndefined();
  });
});

describe('upcomingLabel', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 10, 4, 15, 0) }));
  afterEach(() => vi.useRealTimers());

  const none = { releaseDate: null, firstAirDate: null, nextEpisodeToAir: null };

  it('names the next episode while it has not aired', () => {
    const label = upcomingLabel({ ...none, firstAirDate: '2020-01-01', nextEpisodeToAir: { seasonNumber: 2, episodeNumber: 5, airDate: '2026-11-14' } });
    expect(label).toMatch(/^S2E5 .*14/);
    expect(label).not.toContain('2026');
  });

  it('still counts an episode airing today', () => {
    expect(upcomingLabel({ ...none, nextEpisodeToAir: { seasonNumber: 1, episodeNumber: 1, airDate: '2026-11-04' } })).toMatch(/^S1E1 /);
  });

  it('names the year of a date in another year', () => {
    expect(upcomingLabel({ ...none, releaseDate: '2027-02-03' })).toContain('2027');
  });

  it('falls back to the premiere when the next episode has aired or has no date', () => {
    const premiere = upcomingLabel({ ...none, firstAirDate: '2026-12-01', nextEpisodeToAir: { seasonNumber: 1, episodeNumber: 1, airDate: '2026-11-03' } });
    expect(premiere).toBeDefined();
    expect(premiere).not.toMatch(/^S1E1/);
    expect(upcomingLabel({ ...none, firstAirDate: '2026-12-01', nextEpisodeToAir: { seasonNumber: 1, episodeNumber: 1, airDate: null } })).toBe(premiere);
  });

  it('accepts full timestamps as well as dates', () => {
    expect(upcomingLabel({ ...none, releaseDate: '2026-11-20T00:00:00.000Z' })).toBeDefined();
  });

  it('says nothing about a title that is already out, or has no date', () => {
    expect(upcomingLabel({ ...none, releaseDate: '2026-11-03' })).toBeUndefined();
    expect(upcomingLabel(none)).toBeUndefined();
    expect(upcomingLabel({ ...none, releaseDate: '' })).toBeUndefined();
  });
});

describe('nextEpisode', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 10, 4, 15, 0) }));
  afterEach(() => vi.useRealTimers());

  const episode = (airDate: string | null, name?: string | null) => ({ nextEpisodeToAir: { seasonNumber: 2, episodeNumber: 5, airDate, name } });

  it('gives the next episode while it airs today or later', () => {
    expect(nextEpisode(episode('2026-11-14', 'The Rains'))).toEqual({ seasonNumber: 2, episodeNumber: 5, airDate: '2026-11-14', name: 'The Rains' });
    expect(nextEpisode(episode('2026-11-04'))?.airDate).toBe('2026-11-04');
  });

  it('gives nothing once the date has passed, without a date, or without a next episode', () => {
    expect(nextEpisode(episode('2026-11-03'))).toBeUndefined();
    expect(nextEpisode(episode(null))).toBeUndefined();
    expect(nextEpisode({ nextEpisodeToAir: null })).toBeUndefined();
    expect(nextEpisode({})).toBeUndefined();
  });

  it('drops TMDB’s stand-in names, keeping real ones with numbers', () => {
    expect(nextEpisode(episode('2026-11-14', 'Episode 5'))?.name).toBeUndefined();
    expect(nextEpisode(episode('2026-11-14', 'Avsnitt 5'))?.name).toBeUndefined();
    expect(nextEpisode(episode('2026-11-14', 'Day 1, Part 2'))?.name).toBe('Day 1, Part 2');
    expect(nextEpisode(episode('2026-11-14', '1984'))?.name).toBe('1984');
  });
});

describe('pendingEpisodes', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 10, 4, 15, 0) }));
  afterEach(() => vi.useRealTimers());

  const season = {
    seasonNumber: 3,
    episodes: [
      { seasonNumber: 3, episodeNumber: 1, airDate: '2026-10-14', name: 'Owned' },
      { seasonNumber: 3, episodeNumber: 2, airDate: '2026-10-21', name: 'Grabbing' },
      { seasonNumber: 3, episodeNumber: 3, airDate: '2026-10-28', name: 'Not found yet' },
      { seasonNumber: 3, episodeNumber: 4, airDate: '2026-11-04', name: 'Episode 4' },
      { seasonNumber: 3, episodeNumber: 5, airDate: '2026-11-11', name: 'Finale', stillPath: '/still.jpg' },
      { seasonNumber: 3, episodeNumber: 6, airDate: null, name: null },
    ],
  };
  const downloads = [
    { size: 1000, sizeLeft: 250, episode: { seasonNumber: 3, episodeNumber: 2 } },
    // Same episode number in another season: not this one.
    { size: 1000, sizeLeft: 1000, episode: { seasonNumber: 2, episodeNumber: 3 } },
  ];

  it('lists what the library lacks, with air dates and the download in progress', () => {
    const pending = pendingEpisodes(season, new Set([1]), 'partial', downloads);
    expect(pending.map(({ episodeNumber, state, aired }) => [episodeNumber, state, aired])).toEqual([
      [2, 'downloading', true],
      [3, 'tracked', true],
      // Airing today counts as still to come.
      [4, 'tracked', false],
      [5, 'tracked', false],
      [6, 'tracked', false],
    ]);
    expect(pending[0].download?.percent).toBe(75);
    expect(pending[2].name).toBeUndefined();
    expect(pending[3]).toMatchObject({ name: 'Finale', stillPath: '/still.jpg', airDate: '2026-11-11' });
    expect(pending[4].airDate).toBeUndefined();
  });

  it('follows the season: tracked once in Sonarr, requested while awaiting approval, else untracked', () => {
    const states = (state: Parameters<typeof pendingEpisodes>[2]) => pendingEpisodes(season, new Set([1, 2]), state, []).map((episode) => episode.state);
    expect(new Set(states('available'))).toEqual(new Set(['tracked']));
    expect(new Set(states('processing'))).toEqual(new Set(['tracked']));
    expect(new Set(states('requested'))).toEqual(new Set(['requested']));
    expect(new Set(states('missing'))).toEqual(new Set(['untracked']));
    expect(new Set(states('blocked'))).toEqual(new Set(['untracked']));
  });

  it('lists nothing when the library has every episode', () => {
    expect(pendingEpisodes(season, new Set([1, 2, 3, 4, 5, 6]), 'available', downloads)).toEqual([]);
  });

  it('lists nothing when the library numbers past the end of TMDB\'s season, as when they split it differently', () => {
    expect(pendingEpisodes(season, new Set([1, 2, 7]), 'partial', downloads)).toEqual([]);
  });
});

describe('sameSeasons', () => {
  const entry = (seasonNumber: number): SeasonEntry => ({ seasonNumber, state: 'available' });

  it('holds when TMDB lists every season the library has, specials aside', () => {
    expect(sameSeasons([entry(1), entry(2), entry(3)], [0, 1, 3])).toBe(true);
  });

  it('fails when the library has a season TMDB lacks, as with anime TMDB keeps in one season', () => {
    // Oshi no Ko: TMDB has one season of 35 episodes, the library TVDB's seasons 1 and 2.
    expect(sameSeasons([entry(1)], [1, 2])).toBe(false);
  });
});

describe('unlistedSeasons', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 10, 4, 15, 0) }));
  afterEach(() => vi.useRealTimers());

  const entry = (seasonNumber: number, state: SeasonEntry['state'], airDate: string | null = '2020-01-01'): SeasonEntry => ({ seasonNumber, state, airDate });
  const numbers = (entries: SeasonEntry[]) => entries.map(({ seasonNumber }) => seasonNumber);

  it('adds seasons on their way, requested, or still to premiere', () => {
    const entries = [entry(0, 'processing'), entry(1, 'available'), entry(2, 'missing'), entry(3, 'processing'), entry(4, 'requested'), entry(5, 'missing', '2027-01-10'), entry(6, 'missing', '2026-10-01')];
    expect(numbers(unlistedSeasons(entries, new Set([1])))).toEqual([3, 4, 5]);
  });

  it('leaves out seasons long out that no one asked for, and announced ones without a date', () => {
    expect(numbers(unlistedSeasons([entry(2, 'missing'), entry(3, 'missing', null), entry(4, 'blocked')], new Set([1])))).toEqual([]);
  });
});

describe('formatAirDay', () => {
  // Late in the evening, so a UTC-based count would already be on the next day in some zones.
  beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 10, 4, 23, 30) }));
  afterEach(() => vi.useRealTimers());

  it('counts whole local days', () => {
    expect(daysUntil('2026-11-04')).toBe(0);
    expect(daysUntil('2026-11-05T00:00:00.000Z')).toBe(1);
    expect(daysUntil('2026-11-03')).toBe(-1);
    // Across the change from summer time, a day short of 24 hours.
    expect(daysUntil('2027-03-29')).toBe(145);
  });

  it('says today and tomorrow in words', () => {
    expect(formatAirDay('2026-11-04')).toBe(t.request.today);
    expect(formatAirDay('2026-11-05')).toBe(t.request.tomorrow);
  });

  it('gives later days with their weekday', () => {
    const label = formatAirDay('2026-11-13');
    expect(label).toContain('13');
    expect(label).toContain(new Date(2026, 10, 13).toLocaleDateString(localeTag, { weekday: 'short' }));
    expect(label).not.toContain('2026');
  });
});

describe('stillUrl', () => {
  it('takes a TMDB still at card size instead of the original', () => {
    expect(stillUrl('https://image.tmdb.org/t/p/original//still.jpg')).toBe('https://image.tmdb.org/t/p/w300/still.jpg');
  });

  it('keeps any other address, such as TVDB\'s for anime', () => {
    const tvdb = 'https://artworks.thetvdb.com/banners/v4/episode/1/screencap/a.jpg';
    expect(stillUrl(tvdb)).toBe(tvdb);
  });

  it('builds the address from a bare TMDB path, and has none for an empty one', () => {
    expect(stillUrl('/still.jpg')).toBe('https://image.tmdb.org/t/p/w300/still.jpg');
    expect(stillUrl('')).toBeUndefined();
    expect(stillUrl(null)).toBeUndefined();
  });
});

describe('downloadProgress', () => {
  it('is undefined with nothing downloading or no sizes yet', () => {
    expect(downloadProgress([])).toBeUndefined();
    expect(downloadProgress([{ size: 0, sizeLeft: 0 }])).toBeUndefined();
  });

  it('combines downloads by size and finishes with the last one', () => {
    const progress = downloadProgress([
      { size: 1000, sizeLeft: 250, estimatedCompletionTime: '2026-11-04T12:00:00.000Z' },
      { size: 3000, sizeLeft: 3000, estimatedCompletionTime: '2026-11-04T14:00:00.000Z' },
      { size: 1000, sizeLeft: 0, estimatedCompletionTime: null },
    ]);
    expect(progress?.percent).toBe(35);
    expect(progress?.eta?.toISOString()).toBe('2026-11-04T14:00:00.000Z');
  });

  it('has no estimate when no download gives one', () => {
    expect(downloadProgress([{ size: 10, sizeLeft: 5 }])).toEqual({ percent: 50, eta: undefined });
  });
});

describe('withdrawable', () => {
  const me: SeerrUser = { id: 10, displayName: 'me', canManage: false };
  const admin: SeerrUser = { id: 99, displayName: 'admin', canManage: true };
  const info: MediaInfo = {
    id: 1,
    status: MediaStatus.Processing,
    requests: [
      request({ id: 1, status: Request.Pending }),
      request({ id: 2, status: Request.Approved }),
      request({ id: 3, status: Request.Pending, requestedBy: { id: 11 } }),
      request({ id: 4, status: Request.Declined }),
    ],
  };
  const ids = (requests: RequestFixture[]) => requests.map(({ id }) => id);

  it('lets a user withdraw only their own requests still awaiting approval', () => {
    expect(ids(withdrawable(info, me))).toEqual([1]);
  });

  it('lets a manager withdraw every request', () => {
    expect(ids(withdrawable(info, admin))).toEqual([1, 2, 3, 4]);
  });

  it('has nothing to withdraw on a title without requests', () => {
    expect(withdrawable({ id: 1, status: MediaStatus.Unknown }, admin)).toEqual([]);
    expect(withdrawable({ id: 1, status: MediaStatus.Unknown, requests: null }, me)).toEqual([]);
  });
});

describe('Seerr responses', () => {
  const BASE = 'https://seerr.example.com/';
  /** Seerr at the network edge: each test queues the answer to its next request. */
  const seerr = setupServer();
  const sent: string[] = [];
  seerr.events.on('request:start', ({ request }) => void sent.push(request.url));

  beforeAll(() => seerr.listen({ onUnhandledFrame: 'error' }));
  afterEach(() => {
    seerr.resetHandlers();
    sent.length = 0;
  });
  afterAll(() => seerr.close());

  function respond(body: unknown, status = 200) {
    seerr.use(http.all(`${BASE}*`, () => (body === undefined ? new HttpResponse(null, { status }) : HttpResponse.json(body, { status })), { once: true }));
  }

  async function run<T>(options: { queryFn?: unknown }): Promise<T> {
    const { queryFn } = options;
    if (typeof queryFn !== 'function') throw new Error('no queryFn');
    return queryFn({ signal: new AbortController().signal });
  }

  const requestedBy = { id: 10, displayName: 'Alve', email: 'a@example.com', permissions: 32, avatar: '/avatar.png', userType: 3 };

  /** Shaped like `GET /api/v1/tv/:id`: TMDB's series details merged with Seerr's media record. */
  const tvDetails = {
    id: 1399,
    name: 'Game of Thrones',
    originalName: 'Game of Thrones',
    overview: 'Seven noble families fight for control of the mythical land of Westeros.',
    posterPath: '/1XS1oqL89opfnbLl8WnZY1O1uJx.jpg',
    backdropPath: null,
    firstAirDate: '2011-04-17',
    lastAirDate: '2019-05-19',
    inProduction: false,
    nextEpisodeToAir: null,
    lastEpisodeToAir: { id: 1551830, airDate: '2019-05-19', episodeNumber: 6, seasonNumber: 8, name: 'The Iron Throne' },
    seasons: [
      { id: 3627, airDate: '2010-12-05', episodeCount: 284, name: 'Specials', overview: '', posterPath: null, seasonNumber: 0 },
      { id: 3624, airDate: '2011-04-17', episodeCount: 10, name: 'Season 1', overview: '', posterPath: '/s1.jpg', seasonNumber: 1 },
      { id: 3625, airDate: '2012-04-01', episodeCount: 10, name: 'Season 2', overview: '', posterPath: '/s2.jpg', seasonNumber: 2 },
      { id: 3626, airDate: null, episodeCount: 0, name: 'Season 3', overview: '', posterPath: null, seasonNumber: 3 },
    ],
    mediaInfo: {
      id: 7,
      tmdbId: 1399,
      tvdbId: 121361,
      mediaType: 'tv',
      status: MediaStatus.PartiallyAvailable,
      status4k: MediaStatus.Unknown,
      createdAt: '2024-01-01T00:00:00.000Z',
      seasons: [
        { id: 1, seasonNumber: 1, status: MediaStatus.Available, status4k: MediaStatus.Unknown },
        { id: 2, seasonNumber: 2, status: MediaStatus.Unknown, status4k: MediaStatus.Processing },
      ],
      requests: [
        {
          id: 50,
          status: Request.Approved,
          is4k: true,
          requestedBy,
          modifiedBy: null,
          seasons: [{ id: 1, seasonNumber: 2, status: Request.Approved }],
        },
        { id: 51, status: Request.Declined, is4k: false, requestedBy, seasons: [{ id: 2, seasonNumber: 2, status: Request.Declined }] },
        { id: 52, status: Request.Completed, is4k: false, requestedBy, seasons: [{ id: 3, seasonNumber: 1, status: Request.Completed }] },
      ],
      downloadStatus: [],
      downloadStatus4k: [{ size: 100, sizeLeft: 50, estimatedCompletionTime: '2026-11-05T00:00:00.000Z', title: 'GoT S02', status: 'downloading' }],
      serviceUrl: null,
    },
  };

  it('reads a series, ignoring 4K and settled requests when placing its seasons', async () => {
    respond(tvDetails);
    const details = await run<Parameters<typeof seasonEntries>[0]>(seerrQueries.details(BASE, 'tv', 1399));
    expect(sent[0]).toBe('https://seerr.example.com/api/v1/tv/1399');
    expect(seasonEntries(details).map(({ seasonNumber, state }) => [seasonNumber, state])).toEqual([
      [1, 'available'],
      [2, 'missing'],
      [3, 'missing'],
    ]);
    expect(seasonsToRequest(seasonEntries(details), new Set())).toEqual([2]);
  });

  it('reads every episode of a season', async () => {
    respond({
      id: 3624,
      name: 'Season 3',
      overview: '',
      airDate: '2026-10-14',
      seasonNumber: 3,
      posterPath: null,
      externalIds: { tvdbId: 1 },
      episodes: [
        { id: 1, episodeNumber: 1, seasonNumber: 3, name: 'One', airDate: '2026-10-14', stillPath: '/one.jpg', overview: '', showId: 1399, voteAverage: 0, voteCount: 0, productionCode: '' },
        { id: 2, episodeNumber: 2, seasonNumber: 3, name: 'Episode 2', airDate: null, stillPath: null, overview: '', showId: 1399, voteAverage: 0, voteCount: 0, productionCode: '' },
      ],
    });
    const season = await run<Parameters<typeof pendingEpisodes>[0]>(seerrQueries.season(BASE, 1399, 3));
    expect(sent[0]).toBe('https://seerr.example.com/api/v1/tv/1399/season/3');
    expect(season.episodes.map(({ episodeNumber, airDate }) => [episodeNumber, airDate])).toEqual([
      [1, '2026-10-14'],
      [2, null],
    ]);
  });

  it('reads a series Seerr has never seen, with nulls where TMDB has nothing', async () => {
    respond({
      id: 2,
      name: 'Announced',
      overview: '',
      posterPath: null,
      backdropPath: null,
      firstAirDate: null,
      nextEpisodeToAir: { airDate: null, seasonNumber: 1, episodeNumber: 1 },
      seasons: [{ seasonNumber: 1, airDate: null, episodeCount: null, name: null }],
    });
    const details = await run<Parameters<typeof seasonEntries>[0] & Parameters<typeof upcomingLabel>[0]>(seerrQueries.details(BASE, 'tv', 2));
    expect(details.mediaInfo).toBeUndefined();
    expect(seasonEntries(details)).toEqual([{ seasonNumber: 1, airDate: null, episodeCount: null, name: null, state: 'missing' }]);
    expect(upcomingLabel(details)).toBeUndefined();
  });

  it('reads a movie with a blocklisted or deleted record', async () => {
    for (const status of [MediaStatus.Blocklisted, MediaStatus.Deleted]) {
      respond({
        id: 603,
        title: 'The Matrix',
        releaseDate: '1999-03-30',
        posterPath: '/matrix.jpg',
        mediaInfo: { id: 3, tmdbId: 603, mediaType: 'movie', status, requests: [], seasons: [], downloadStatus: null },
      });
      const details = await run<{ title?: string | null; mediaInfo?: MediaInfo | null }>(seerrQueries.details(BASE, 'movie', 603));
      expect(details.title).toBe('The Matrix');
      expect(details.mediaInfo?.status).toBe(status);
    }
  });

  it('turns a refusal into an HttpError with Seerr’s own message', async () => {
    respond({ message: 'Series Quota exceeded.' }, 403);
    const error = await run(seerrQueries.details(BASE, 'tv', 1)).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 403, message: 'Series Quota exceeded.' });
  });

  it('falls back to a generic message when a refusal has no body', async () => {
    respond(undefined, 500);
    await expect(run(seerrQueries.details(BASE, 'tv', 1))).rejects.toMatchObject({ status: 500 });
  });

  it('rejects a response that is not a title', async () => {
    respond({ results: [] });
    await expect(run(seerrQueries.details(BASE, 'tv', 1))).rejects.toThrow();
  });

  describe('requested titles', () => {
    const item = (tmdbId: number, mediaType: 'movie' | 'tv', status: number, extra: object = {}) => ({
      media: { id: tmdbId, tmdbId, mediaType, status, requests: null, ...extra },
    });

    it('lists each title once and drops those that became available', async () => {
      respond({
        pageInfo: { pages: 1, pageSize: 40, results: 5, page: 1 },
        results: [
          item(1, 'tv', MediaStatus.Processing),
          item(1, 'tv', MediaStatus.Processing),
          item(1, 'movie', MediaStatus.Pending),
          item(2, 'movie', MediaStatus.Available),
          item(3, 'tv', MediaStatus.PartiallyAvailable),
        ],
      });
      const requested = await run<{ tmdbId: number; mediaType: string }[]>(seerrQueries.requested(BASE));
      expect(new URL(sent[0]).searchParams.get('filter')).toBe('unavailable');
      expect(requested.map(({ mediaType, tmdbId }) => `${mediaType}-${tmdbId}`)).toEqual(['tv-1', 'movie-1', 'tv-3']);
    });

    it('polls only while something downloads', () => {
      const { refetchInterval } = seerrQueries.requested(BASE);
      if (typeof refetchInterval !== 'function') throw new Error('expected a function');
      const interval = (data: unknown) => refetchInterval({ state: { data } } as Parameters<typeof refetchInterval>[0]);
      expect(interval(undefined)).toBe(false);
      expect(interval([{ downloadStatus: [] }, { downloadStatus: null }])).toBe(false);
      expect(interval([{ downloadStatus: [] }, { downloadStatus: [{ size: 1, sizeLeft: 1 }] }])).toEqual(expect.any(Number));
    });
  });
});
