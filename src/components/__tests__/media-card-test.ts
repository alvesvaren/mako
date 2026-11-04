import type { BaseItem } from '@/lib/jellyfin/api';

import { progressOf } from '../media-card';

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
