import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { MediaStatus, seerrQueries, statusLabel, tmdbImage } from '@/lib/seerr';
import { motion, space, type } from '@/theme';

import { Card } from './card';
import { ROW_SNAP_OFFSET } from './row';

/** Seerr search results that are not already in the library. Renders nothing when Seerr is not set up. */
export function SeerrRow({ term }: { term: string }) {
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
            subtitle={(item.releaseDate ?? item.firstAirDate)?.slice(0, 4)}
            badge={item.mediaInfo ? statusLabel[item.mediaInfo.status] : undefined}
            onPress={() => router.push({ pathname: '/request', params: { mediaType: item.mediaType, id: String(item.id) } })}
            snapOffset={space.gutter}
          />
        )}
        snapToAlignment="item"
        scrollAnimationDuration={motion.scroll}
        contentContainerStyle={styles.content}
        showsHorizontalScrollIndicator={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginTop: space.lg, marginHorizontal: -space.gutter },
  title: { marginLeft: space.gutter, marginBottom: space.sm },
  content: { paddingHorizontal: space.gutter, paddingVertical: space.xs, gap: space.md },
});
