import { FlatList, StyleSheet, useWindowDimensions } from 'react-native';

import type { BaseItem } from '@/lib/jellyfin/api';
import { cardSize, motion, space } from '@/theme';

import { MediaCard } from './media-card';

/** A card that is not a library item, placed in the grid after the items. */
export type GridCell = { key: string; card: React.ReactElement };

type Props = {
  items: BaseItem[];
  trailing?: GridCell[];
  onSelect: (item: BaseItem) => void;
  onEndReached?: () => void;
  header?: React.ReactElement;
  footer?: React.ReactElement;
};

export function PosterGrid({ items, trailing = [], onSelect, onEndReached, header, footer }: Props) {
  const { width } = useWindowDimensions();
  const columns = Math.max(1, Math.floor((width - space.gutter * 2 + space.md) / (cardSize.poster.width + space.md)));

  return (
    <FlatList
      key={columns}
      data={[...items, ...trailing]}
      numColumns={columns}
      keyExtractor={(entry) => ('card' in entry ? entry.key : entry.Id)}
      renderItem={({ item: entry }) =>
        'card' in entry ? entry.card : <MediaCard item={entry} variant="poster" onPress={() => onSelect(entry)} snapOffset={space.lg} />
      }
      ListHeaderComponent={header}
      ListFooterComponent={footer}
      columnWrapperStyle={columns > 1 ? styles.gridRow : undefined}
      contentContainerStyle={styles.content}
      snapToAlignment="item"
      scrollAnimationDuration={motion.scroll}
      onEndReached={onEndReached}
      onEndReachedThreshold={1.5}
      initialNumToRender={columns * 3}
      windowSize={7}
      removeClippedSubviews
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.gutter, paddingTop: space.lg, paddingBottom: space.xl },
  gridRow: { gap: space.md, marginBottom: space.lg },
});
