import { useQueries, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { FlatList, StyleSheet, Text, View } from 'react-native';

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

/** Seerr search results that are not already in the library. Renders nothing when Seerr is not set up. */
export function SeerrSearchRow({ term }: { term: string }) {
  const { data: connection } = useQuery(seerrQueries.connection());
  const { data: results = [] } = useQuery(seerrQueries.search(connection?.base, term));
  const missing = results.filter(({ mediaInfo }) => mediaInfo?.status !== MediaStatus.Available);
  if (!missing.length) return null;

  return (
    <View style={styles.row} scrollSnapOffset={ROW_SNAP_OFFSET}>
      <Text style={[type.section, styles.title]}>Begär via Seerr</Text>
      <FlatList
        horizontal
        data={missing}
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
    </View>
  );
}

const MINUTE_MS = 60_000;

/** `25 min`, `3 h` or `4 d`: how long until `eta`, rounded to the unit that fits a card. */
function formatTimeLeft(eta: Date) {
  const minutes = Math.max(1, Math.round((eta.getTime() - Date.now()) / MINUTE_MS));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h` : `${Math.round(hours / 24)} d`;
}

/** How far a requested title has come: downloading, waiting for its premiere, approval, or a release to grab. */
function requestedCaption(media: RequestedMedia, details: SeerrDetails | undefined) {
  const download = downloadProgress(media.downloadStatus ?? []);
  if (download) {
    const eta = download.eta && `${formatTimeLeft(download.eta)} kvar`;
    return { badge: 'Hämtar', progress: download.percent, subtitle: [`${download.percent} %`, eta].filter(Boolean).join(' · ') };
  }
  const upcoming = details && upcomingLabel(details);
  const badge = media.status === MediaStatus.Pending ? 'Begärd' : upcoming ? 'Kommer' : 'Söker';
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
