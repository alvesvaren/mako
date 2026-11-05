import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';

import { t } from '@/i18n';
import type { BaseItem } from '@/lib/jellyfin/api';
import { libraryQueries } from '@/lib/jellyfin/library';
import {
  formatAirDay,
  formatDay,
  nextEpisode,
  pendingEpisodes,
  seasonEntries,
  seerrQueries,
  tmdbImage,
  type PendingEpisode,
  type PendingState,
} from '@/lib/seerr';
import { space } from '@/theme';

import { Card } from './card';
import { formatTimeLeft } from './seerr-row';

/**
 * Seerr's view of a series in the library: TMDB's seasons with their state, and Sonarr's queue.
 * Undefined without Seerr, without a TMDB id, or while it loads or fails.
 */
export function useSeriesSeerr(seriesId: string) {
  const { data: series } = useQuery(libraryQueries.item(seriesId));
  const tmdbId = Number(series?.ProviderIds?.Tmdb) || 0;
  const { data: connection } = useQuery(seerrQueries.connection());
  const { data: details } = useQuery({ ...seerrQueries.details(connection?.base, 'tv', tmdbId), enabled: Boolean(connection && tmdbId) });
  if (!connection || !details) return undefined;
  return {
    base: connection.base,
    tmdbId,
    entries: seasonEntries(details),
    downloads: details.mediaInfo?.downloadStatus ?? [],
    nextSeason: nextEpisode(details)?.seasonNumber,
  };
}

export type SeriesSeerr = NonNullable<ReturnType<typeof useSeriesSeerr>>;

/** Episode numbers the library has, counting every episode of a file that holds several. */
function ownedNumbers(episodes: BaseItem[]) {
  return new Set(
    episodes.flatMap(({ IndexNumber: first, IndexNumberEnd: last }) =>
      first == null ? [] : Array.from({ length: Math.max(0, (last ?? first) - first) + 1 }, (_, offset) => first + offset),
    ),
  );
}

/**
 * The episodes of one season that TMDB lists and the library lacks: still to air, on their way, or
 * missing. Empty until the library's episodes and Seerr's season are both in, and for specials, which
 * TMDB numbers differently from most libraries.
 */
export function usePendingEpisodes(seerr: SeriesSeerr | undefined, seasonNumber: number | null | undefined, library: BaseItem[] | undefined) {
  const number = seasonNumber ?? 0;
  const wanted = Boolean(seerr && number > 0);
  const { data: season, isLoading } = useQuery({ ...seerrQueries.season(seerr?.base, seerr?.tmdbId ?? 0, number), enabled: wanted });
  if (!seerr || !season || !library || !wanted) return { pending: [], loading: wanted && isLoading };
  const state = seerr.entries.find((entry) => entry.seasonNumber === number)?.state ?? 'missing';
  return { pending: pendingEpisodes(season, ownedNumbers(library), state, seerr.downloads), loading: false };
}

const badgeOf: Record<PendingState, string | undefined> = {
  downloading: t.home.downloading,
  tracked: t.item.willDownload,
  requested: t.request.statusPending,
  untracked: undefined,
};

/** When it airs, or how far its download has come. */
function subtitleOf({ airDate, aired, download }: PendingEpisode) {
  if (download) return [t.home.percent(download.percent), download.eta && t.home.timeLeft(formatTimeLeft(download.eta))].filter(Boolean).join(' · ');
  if (!airDate) return t.item.noAirDate;
  return aired ? t.item.aired(formatDay(airDate)) : t.item.airs(formatAirDay(airDate));
}

type Props = {
  episode: PendingEpisode;
  tmdbId: number;
  /** Artwork while TMDB has no still for the episode, such as the series' backdrop. */
  fallbackImage: string | undefined;
  onFocus?: () => void;
};

/**
 * An episode not in the library, faded, in line with the season's own episodes. Pressing one that no
 * one has asked for opens the request screen; the others have nothing to do yet.
 */
export function PendingEpisodeCard({ episode, tmdbId, fallbackImage, onFocus }: Props) {
  const untracked = episode.state === 'untracked';
  return (
    <Card
      id={`pending-${episode.seasonNumber}-${episode.episodeNumber}`}
      variant="landscape"
      imageUri={tmdbImage(episode.stillPath, 'w300') ?? fallbackImage}
      title={`${episode.episodeNumber}. ${episode.name ?? t.item.episode(episode.episodeNumber)}`}
      subtitle={subtitleOf(episode)}
      badge={badgeOf[episode.state] ?? (episode.aired ? t.item.missing : undefined)}
      progress={episode.download?.percent}
      pending
      onPress={() => {
        if (untracked) router.push({ pathname: '/request', params: { mediaType: 'tv', id: String(tmdbId) } });
      }}
      onFocus={onFocus}
      snapOffset={space.gutter}
    />
  );
}
