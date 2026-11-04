import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { MediaStatus, seerrQueries, statusLabel, tmdbImage, upcomingLabel, type SeerrDetails, type SeerrResult } from '@/lib/seerr';
import { cardSize, motion, space, type } from '@/theme';

import { Card } from './card';
import { ROW_SNAP_OFFSET } from './row';

type SeerrItem = SeerrResult | SeerrDetails;

const stride = cardSize.poster.width + space.md;

function SeerrRow({ title, items, subtitleFor }: { title: string; items: SeerrItem[]; subtitleFor: (item: SeerrItem) => string | undefined }) {
  if (!items.length) return null;

  return (
    <View style={styles.row} scrollSnapOffset={ROW_SNAP_OFFSET}>
      <Text style={[type.section, styles.title]}>{title}</Text>
      <FlatList
        horizontal
        data={items}
        keyExtractor={({ mediaType, id }) => `${mediaType}-${id}`}
        renderItem={({ item }) => (
          <Card
            id={`${item.mediaType}-${item.id}`}
            variant="poster"
            imageUri={tmdbImage(item.posterPath, 'w300')}
            title={item.title ?? item.name}
            subtitle={subtitleFor(item)}
            badge={item.mediaInfo ? statusLabel[item.mediaInfo.status] : undefined}
            onPress={() => router.push({ pathname: '/request', params: { mediaType: item.mediaType, id: String(item.id) } })}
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

const yearOf = (item: SeerrItem) => (item.releaseDate ?? item.firstAirDate)?.slice(0, 4);

/** Seerr search results that are not already in the library. Renders nothing when Seerr is not set up. */
export function SeerrSearchRow({ term }: { term: string }) {
  const { data: connection } = useQuery(seerrQueries.connection());
  const { data: results = [] } = useQuery(seerrQueries.search(connection?.base, term));
  const missing = results.filter(({ mediaInfo }) => mediaInfo?.status !== MediaStatus.Available);
  return <SeerrRow title="Begär via Seerr" items={missing} subtitleFor={yearOf} />;
}

/** Requested titles on their way into the library, with the premiere or next air date when known. */
export function SeerrUpcomingRow() {
  const { data: connection } = useQuery(seerrQueries.connection());
  const { data: upcoming = [] } = useQuery(seerrQueries.upcoming(connection?.base));
  return <SeerrRow title="Snart tillgängligt" items={upcoming} subtitleFor={(item) => upcomingLabel(item) ?? yearOf(item)} />;
}

const styles = StyleSheet.create({
  row: { marginBottom: space.lg },
  title: { marginLeft: space.gutter, marginBottom: space.sm },
  content: { paddingHorizontal: space.gutter, paddingVertical: space.sm, gap: space.md },
});
