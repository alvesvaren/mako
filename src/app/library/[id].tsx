import { useInfiniteQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { PosterGrid } from '@/components/poster-grid';
import { libraryQueries } from '@/lib/jellyfin/library';
import { colors, space, type } from '@/theme';

export default function Library() {
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { data = [], fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery(libraryQueries.library(id));

  return (
    <View style={styles.screen}>
      <Text style={[type.title, styles.title]}>{title}</Text>
      <PosterGrid
        items={data}
        onSelect={({ Id }) => router.push({ pathname: '/item/[id]', params: { id: Id } })}
        onEndReached={() => hasNextPage && !isFetchingNextPage && fetchNextPage()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  title: { paddingHorizontal: space.gutter, paddingTop: space.lg },
});
