import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { FlatList, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';

import { t } from '@/i18n';
import type { BaseItem } from '@/lib/jellyfin/api';
import {
  downloadProgress,
  MediaStatus,
  seerrQueries,
  statusLabel,
  tmdbImage,
  upcomingLabel,
  type RequestedMedia,
  type SeerrDetails,
  type SeerrResult,
} from '@/lib/seerr';
import { cardSize, motion, space, type } from '@/theme';

import { Card } from './card';
import type { GridCell } from './poster-grid';
import { ROW_SNAP_OFFSET } from './row';

const stride = cardSize.poster.width + space.md;

const openRequest = ({ mediaType, id }: Pick<SeerrResult, 'mediaType' | 'id'>) =>
  router.push({ pathname: '/request', params: { mediaType, id: String(id) } });

const yearOf = ({ releaseDate, firstAirDate }: Pick<SeerrDetails, 'releaseDate' | 'firstAirDate'>) => (releaseDate ?? firstAirDate)?.slice(0, 4);

/**
 * Seerr's hits for a search term that are not in the library yet. Seerr is optional, so its failures
 * come back as `error` for the caller to mention beside the library's results, never in their place.
 * The previous term's hits stay until the new ones arrive, so the row does not blink per keystroke.
 */
export function useSeerrSearch(term: string) {
  const connection = useQuery(seerrQueries.connection());
  const search = useQuery({ ...seerrQueries.search(connection.data?.base, term), placeholderData: keepPreviousData });
  const failed = connection.isError ? connection : search.isError ? search : undefined;
  return {
    results: (search.data ?? []).filter(({ mediaInfo }) => mediaInfo?.status !== MediaStatus.Available),
    /** Seerr is set up and signed in, so search covers it too. */
    connected: Boolean(connection.data),
    /** The first answer is on its way, with nothing to show meanwhile. */
    loading: connection.isLoading || search.isLoading,
    fetching: connection.isFetching || search.isFetching,
    error: failed?.error ?? null,
    retry: () => failed?.refetch(),
  };
}

/** Requestable search hits as a row of posters, each opening its request page. */
export function SeerrResultsRow({ title, results }: { title: string; results: SeerrResult[] }) {
  if (!results.length) return null;
  return (
    <View style={styles.row} scrollSnapOffset={ROW_SNAP_OFFSET}>
      <Text style={[type.section, styles.title]}>{title}</Text>
      {/* Pressing past either end stays put instead of Android jumping to the nearest view elsewhere, often a row above. */}
      <TVFocusGuideView trapFocusLeft trapFocusRight>
      <FlatList
        horizontal
        data={results}
        keyExtractor={({ mediaType, id }) => `${mediaType}-${id}`}
        renderItem={({ item }) => (
          <Card
            id={`${item.mediaType}-${item.id}`}
            variant="poster"
            imageUri={tmdbImage(item.posterPath, 'w300')}
            title={item.title ?? item.name}
            subtitle={yearOf(item)}
            badge={item.mediaInfo ? statusLabel[item.mediaInfo.status] : undefined}
            onPress={() => openRequest(item)}
            snapOffset={space.gutter}
          />
        )}
        getItemLayout={(_, index) => ({ length: stride, offset: space.gutter + stride * index, index })}
        snapToAlignment="item"
        scrollAnimationDuration={motion.scroll}
        contentContainerStyle={styles.content}
        showsHorizontalScrollIndicator={false}
        initialNumToRender={10}
        windowSize={5}
        removeClippedSubviews
      />
      </TVFocusGuideView>
    </View>
  );
}

const MINUTE_MS = 60_000;

/** `25 min`, `3 h` or `4 d`: how long until `eta`, rounded to the unit that fits a card. */
export function formatTimeLeft(eta: Date) {
  const minutes = Math.max(1, Math.round((eta.getTime() - Date.now()) / MINUTE_MS));
  if (minutes < 60) return t.home.minutes(minutes);
  const hours = Math.round(minutes / 60);
  return hours < 48 ? t.home.hours(hours) : t.home.days(Math.round(hours / 24));
}

/** How far a requested title has come: downloading, waiting for its premiere, approval, or a release to grab. */
function requestedCaption(media: RequestedMedia, details: SeerrDetails | undefined) {
  const download = downloadProgress(media.downloadStatus ?? []);
  if (download) {
    const eta = download.eta && t.home.timeLeft(formatTimeLeft(download.eta));
    return { badge: t.home.downloading, progress: download.percent, subtitle: [t.home.percent(download.percent), eta].filter(Boolean).join(' · ') };
  }
  const upcoming = details && upcomingLabel(details);
  const badge = media.status === MediaStatus.Pending ? t.home.requested : upcoming ? t.home.upcoming : t.home.searching;
  return { badge, subtitle: upcoming ?? (details && yearOf(details)) };
}

/**
 * Grid cells for requested titles of one media type that are not in the library yet, faded and
 * marked with their progress. `owned` is the library's own items; requests among them are left out.
 * Pass no media type to get none.
 */
export function useRequestedCells(mediaType: SeerrResult['mediaType'] | undefined, owned: BaseItem[]): GridCell[] {
  const { data: connection } = useQuery(seerrQueries.connection());
  const { data: requested = [] } = useQuery({ ...seerrQueries.requested(connection?.base), enabled: Boolean(connection && mediaType) });
  const ownedTmdb = new Set(owned.flatMap(({ ProviderIds }) => ProviderIds?.Tmdb ?? []));
  const missing = requested.filter((media) => media.mediaType === mediaType && !ownedTmdb.has(String(media.tmdbId)));
  const details = useQueries({ queries: missing.map(({ mediaType, tmdbId }) => seerrQueries.details(connection?.base, mediaType, tmdbId)) });

  return missing.map((media, index) => {
    const info = details[index]?.data;
    const id = `${media.mediaType}-${media.tmdbId}`;
    return {
      key: id,
      card: (
        <Card
          id={id}
          variant="poster"
          imageUri={tmdbImage(info?.posterPath, 'w300')}
          title={info?.title ?? info?.name}
          pending
          onPress={() => openRequest({ mediaType: media.mediaType, id: media.tmdbId })}
          snapOffset={space.lg}
          {...requestedCaption(media, info)}
        />
      ),
    };
  });
}

const styles = StyleSheet.create({
  row: { marginBottom: space.lg },
  title: { marginLeft: space.gutter, marginBottom: space.sm },
  content: { paddingHorizontal: space.gutter, paddingVertical: space.sm, gap: space.md },
});
