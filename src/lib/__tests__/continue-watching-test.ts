import { describe, expect, it } from 'vitest';

import { continueWatching } from '@/lib/continue-watching';
import type { BaseItem } from '@/lib/jellyfin/api';

const NOW = Date.parse('2026-11-08T20:00:00Z');
const daysAgo = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

/** A movie in progress, last played `played` days ago. */
const movie = (name: string, played: number): BaseItem => ({ Id: name, Name: name, Type: 'Movie', UserData: { LastPlayedDate: daysAgo(played) } });

/** An episode named like `Show S1E2`. `played` dates it in the resume and watched lists, `added` in next up. */
const episode = (label: string, { played, added = 400 }: { played?: number; added?: number } = {}): BaseItem => {
  const [, series, season, number] = /^(.*) S(\d+)E(\d+)$/.exec(label) ?? [];
  return {
    Id: label,
    Name: label,
    Type: 'Episode',
    SeriesId: series,
    SeriesName: series,
    ParentIndexNumber: Number(season),
    IndexNumber: Number(number),
    DateCreated: daysAgo(added),
    UserData: { LastPlayedDate: played === undefined ? undefined : daysAgo(played) },
  };
};

const row = (sources: { resume?: BaseItem[]; nextUp?: BaseItem[]; watched?: BaseItem[] }) =>
  continueWatching({ resume: [], nextUp: [], watched: [], ...sources }).map(({ Name }) => Name);

describe('continue watching', () => {
  it('puts the episode after the one just finished ahead of a movie paused days ago', () => {
    // S1E3 finished an hour ago. The movie was paused two days ago.
    expect(
      row({
        resume: [movie('Orbital', 2)],
        nextUp: [episode('Echo S1E4')],
        watched: [episode('Echo S1E3', { played: 0.04 })],
      }),
    ).toEqual(['Echo S1E4', 'Orbital']);
  });

  it('puts a movie paused minutes ago ahead of a series watched yesterday', () => {
    expect(
      row({
        resume: [movie('Orbital', 0.01)],
        nextUp: [episode('Echo S1E4')],
        watched: [episode('Echo S1E3', { played: 1 })],
      }),
    ).toEqual(['Orbital', 'Echo S1E4']);
  });

  it('shows the next episode, not one left halfway and skipped past since', () => {
    // S1E2 was stopped halfway three weeks ago. S1E3 and S1E4 were watched yesterday.
    expect(
      row({
        resume: [episode('Echo S1E2', { played: 21 })],
        nextUp: [episode('Echo S1E5')],
        watched: [episode('Echo S1E4', { played: 1 }), episode('Echo S1E3', { played: 1.1 })],
      }),
    ).toEqual(['Echo S1E5']);
  });

  it('keeps an episode in progress over the series’ next one', () => {
    expect(
      row({
        resume: [episode('Echo S2E7', { played: 1 })],
        nextUp: [episode('Echo S2E5')],
        watched: [episode('Echo S2E4', { played: 5 })],
      }),
    ).toEqual(['Echo S2E7']);
  });

  it('brings back a series the user had caught up on when a new episode arrives', () => {
    // S1E5 was watched four months ago, the day it came out. S1E6 arrived yesterday.
    expect(
      row({
        resume: [movie('Orbital', 3)],
        nextUp: [episode('Weekly S1E6', { added: 1 })],
        watched: [episode('Weekly S1E5', { played: 120 })],
      }),
    ).toEqual(['Weekly S1E6', 'Orbital']);
  });
});
