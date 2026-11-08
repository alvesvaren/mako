import type { BaseItem } from './jellyfin/api';

const LIMIT = 20;

type Sources = {
  /** Titles in progress, as Jellyfin's resume list has them. */
  resume: BaseItem[];
  /** For each series under way, the episode after the last one watched. Leaves out episodes in progress. */
  nextUp: BaseItem[];
  /** The episodes watched last. They date when each series was last watched. */
  watched: BaseItem[];
};

const time = (date: string | null | undefined) => Date.parse(date ?? '') || 0;
const lastPlayed = (item: BaseItem) => time(item.UserData?.LastPlayedDate);

/**
 * Continue watching and next up as one row, with the title the user most likely goes on with first.
 *
 * Each title ranks by its latest activity. That is when it was last played, and for a next episode,
 * when its series was last watched or when that episode arrived, whichever is later. A new episode of
 * a series the user had caught up on so ranks as if watched the day it arrived. Each series gets one
 * card, the one with the latest activity, so an episode left halfway and skipped past gives way to
 * the episode after the newest one watched.
 */
export function continueWatching({ resume, nextUp, watched }: Sources): BaseItem[] {
  const played = [...watched, ...resume];
  const seriesWatchedAt = (seriesId: string | null | undefined) =>
    Math.max(0, ...played.filter((episode) => episode.SeriesId === seriesId).map(lastPlayed));

  const ranked = [
    ...resume.map((item) => ({ item, at: lastPlayed(item) })),
    ...nextUp.map((item) => ({ item, at: Math.max(seriesWatchedAt(item.SeriesId), time(item.DateCreated)) })),
  ].sort((a, b) => b.at - a.at);

  // The sort is stable, so on a tie the episode in progress, listed first, wins over its series' next.
  const seen = new Set<string>();
  return ranked
    .filter(({ item }) => {
      const key = item.SeriesId ?? item.Id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, LIMIT)
    .map(({ item }) => item);
}
