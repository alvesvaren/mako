import { FlatList, StyleSheet, TVFocusGuideView, useWindowDimensions } from 'react-native';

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
  /** Fills the space below the header while there are no cells: a load, an error or an empty state. */
  empty?: React.ReactElement;
};

export function PosterGrid({ items, trailing = [], onSelect, onEndReached, header, footer, empty }: Props) {
  const { width } = useWindowDimensions();
  const columns = Math.max(1, Math.floor((width - space.gutter * 2 + space.md) / (cardSize.poster.width + space.md)));

  return (
    // Right past the last card of a row stays put instead of jumping to the row above.
    <TVFocusGuideView style={styles.fill} trapFocusLeft trapFocusRight>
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
      ListEmptyComponent={empty}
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
    </TVFocusGuideView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // Grows to the screen's height so an empty state can center in what the header leaves.
  content: { flexGrow: 1, paddingHorizontal: space.gutter, paddingTop: space.lg, paddingBottom: space.xl },
  gridRow: { gap: space.md, marginBottom: space.lg },
});
