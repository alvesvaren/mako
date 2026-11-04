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

/** `14:32` today, otherwise `6 nov`. */
function formatEta(eta: Date) {
  return eta.toDateString() === new Date().toDateString()
    ? eta.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })
    : eta.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' });
}

/** How far a requested title has come: downloading, waiting for its premiere, approval, or a release to grab. */
function requestedCaption(media: RequestedMedia, details: SeerrDetails | undefined) {
  const download = downloadProgress(media.downloadStatus ?? []);
  if (download) {
    const eta = download.eta && `klar ${formatEta(download.eta)}`;
    return { badge: 'Hämtar', progress: download.percent, subtitle: [`${download.percent} %`, eta].filter(Boolean).join(' · ') };
  }
  const upcoming = details && upcomingLabel(details);
  const badge = media.status === MediaStatus.Pending ? 'Begärd' : upcoming ? 'Kommer' : 'Söker';
  return { badge, subtitle: upcoming ?? (details && yearOf(details)) };
}

type RequestedGridProps = {
  mediaType: SeerrResult['mediaType'];
  /** The library's own items; requests already among them are left out. */
  owned: BaseItem[];
};

/** Requested titles of one media type that are not in the library yet, faded and marked with their progress. */
export function SeerrRequestedGrid({ mediaType, owned }: RequestedGridProps) {
  const { data: connection } = useQuery(seerrQueries.connection());
  const { data: requested = [] } = useQuery(seerrQueries.requested(connection?.base));
  const ownedTmdb = new Set(owned.flatMap(({ ProviderIds }) => ProviderIds?.Tmdb ?? []));
  const missing = requested.filter((media) => media.mediaType === mediaType && !ownedTmdb.has(String(media.tmdbId)));
  const details = useQueries({ queries: missing.map(({ tmdbId }) => seerrQueries.details(connection?.base, mediaType, tmdbId)) });
  if (!missing.length) return null;

  const cards = missing.map((media, index) => {
    const info = details[index]?.data;
    return { media, title: info?.title ?? info?.name, imageUri: tmdbImage(info?.posterPath, 'w300'), ...requestedCaption(media, info) };
  });

  return (
    <View style={styles.section}>
      <Text style={[type.section, styles.sectionTitle]}>På väg</Text>
      <View style={styles.grid}>
        {cards.map(({ media, ...card }) => (
          <Card
            key={media.tmdbId}
            id={`${mediaType}-${media.tmdbId}`}
            variant="poster"
            dimmed
            onPress={() => openRequest({ mediaType, id: media.tmdbId })}
            snapOffset={space.lg}
            {...card}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginBottom: space.lg },
  title: { marginLeft: space.gutter, marginBottom: space.sm },
  content: { paddingHorizontal: space.gutter, paddingVertical: space.sm, gap: space.md },
  section: { marginTop: space.md },
  sectionTitle: { marginBottom: space.md },
  // Matches the poster grid above, so the faded cards continue its columns.
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: space.lg },
});
