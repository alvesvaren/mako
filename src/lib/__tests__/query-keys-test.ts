import { describe, expect, it } from 'vitest';

import { carriesPlayedState, libraryQueries, refreshedAfterPlayback } from '@/lib/jellyfin/library';
import { playbackQueries } from '@/lib/jellyfin/playback';
import { DEFAULT_VIEW } from '@/lib/library-view';
import { seerrQueries } from '@/lib/seerr';

/** Which cached queries refresh when watched state changes or playback stops. */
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
      libraryQueries.collection('set1'),
    ].map(({ queryKey }) => queryKey);
    expect(keys.filter((queryKey) => !carriesPlayedState({ queryKey }))).toEqual([]);
  });

  it('leaves streams, other services and home’s random picks alone', () => {
    expect(carriesPlayedState({ queryKey: playbackQueries.stream('item1', 0).queryKey })).toBe(false);
    expect(carriesPlayedState({ queryKey: seerrQueries.connection().queryKey })).toBe(false);
    expect(carriesPlayedState({ queryKey: libraryQueries.views().queryKey })).toBe(false);
    expect(carriesPlayedState({ queryKey: libraryQueries.suggestions('lib1').queryKey })).toBe(false);
  });
});

describe('refreshedAfterPlayback', () => {
  it('refreshes everything but the stream in use and home’s random picks', () => {
    expect(refreshedAfterPlayback({ queryKey: libraryQueries.latest('lib1').queryKey })).toBe(true);
    expect(refreshedAfterPlayback({ queryKey: libraryQueries.resume().queryKey })).toBe(true);
    expect(refreshedAfterPlayback({ queryKey: playbackQueries.stream('item1', 0).queryKey })).toBe(false);
    expect(refreshedAfterPlayback({ queryKey: libraryQueries.suggestions('lib1').queryKey })).toBe(false);
  });
});

describe('library grid cache', () => {
  it('caches each view apart', () => {
    const views = [DEFAULT_VIEW, { sort: 'added', unplayed: false }, { sort: 'name', unplayed: true }] as const;
    const hashes = views.map((view) => JSON.stringify(libraryQueries.library('lib', view).queryKey));
    expect(new Set(hashes).size).toBe(3);
  });
});
