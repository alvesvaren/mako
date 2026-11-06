import { describe, expect, it } from 'vitest';
import type { BaseItem } from '@/lib/jellyfin/api';

import { captions, progressOf } from '../media-card';

const item = (Type: string, UserData: BaseItem['UserData']): BaseItem => ({ Id: 'id', Type, UserData });

describe('progressOf', () => {
  it('draws a bar for a video in progress', () => {
    expect(progressOf(item('Episode', { PlayedPercentage: 40 }))).toEqual({ progress: 40 });
    expect(progressOf(item('Movie', null))).toEqual({ progress: 0 });
  });

  it('counts unwatched episodes of a started series or season instead of a bar', () => {
    expect(progressOf(item('Series', { PlayedPercentage: 30, UnplayedItemCount: 7 }))).toEqual({ progress: 0, unwatched: 7 });
    expect(progressOf(item('Season', { PlayedPercentage: 50, UnplayedItemCount: 2 }))).toEqual({ progress: 0, unwatched: 2 });
  });

  it('shows no count before the first episode or after the last', () => {
    expect(progressOf(item('Series', { PlayedPercentage: 0, UnplayedItemCount: 12 }))).toEqual({ progress: 0, unwatched: undefined });
    expect(progressOf(item('Series', { Played: true, UnplayedItemCount: 0 }))).toEqual({ progress: 0, unwatched: undefined });
  });
});

describe('captions', () => {
  const episode: BaseItem = { Id: 'e', Type: 'Episode', Name: 'The Journey', SeriesName: 'Frieren', ParentIndexNumber: 1, IndexNumber: 2 };

  it('names the series on episode cards in mixed rows', () => {
    expect(captions(episode, 'landscape')).toEqual({ title: 'Frieren', subtitle: 'S1:E2 · The Journey' });
  });

  it('gives one line, number and name, among the series’ own episodes', () => {
    expect(captions(episode, 'landscape', true)).toEqual({ title: '2. The Journey' });
    expect(captions({ ...episode, IndexNumber: null }, 'landscape', true)).toEqual({ title: 'The Journey' });
  });
});
