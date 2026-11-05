import { FlatList, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';

import type { BaseItem } from '@/lib/jellyfin/api';
import { cardSize, motion, space, type } from '@/theme';

import { MediaCard } from './media-card';

type Props = {
  title: string;
  items: BaseItem[] | undefined;
  variant: 'poster' | 'landscape';
  onSelect: (item: BaseItem) => void;
  /** Holding OK on a card. */
  onLongPress?: (item: BaseItem) => void;
  /** Any card in the row took focus. */
  onFocus?: () => void;
  autoFocus?: boolean;
  /** Where this row lands when one of its cards takes focus. */
  snapOffset?: number;
  /** Starts scrolled to this card. */
  initialIndex?: number;
  /** The card drawn as the current one. */
  selectedId?: string;
  /** The episodes of one series: cards leave out the series name. */
  withinSeries?: boolean;
};

export const ROW_SNAP_OFFSET = space.lg;

export function Row({ title, items = [], variant, onSelect, onLongPress, onFocus, autoFocus, snapOffset = ROW_SNAP_OFFSET, initialIndex, selectedId, withinSeries }: Props) {
  if (!items.length) return null;
  const stride = cardSize[variant].width + space.md;

  return (
    <View style={styles.row} scrollSnapOffset={snapOffset}>
      <Text style={[type.section, styles.title]}>{title}</Text>
      {/* Pressing past either end stays put instead of Android jumping to the nearest view elsewhere, often a row above. */}
      <TVFocusGuideView trapFocusLeft trapFocusRight>
      <FlatList
        horizontal
        data={items}
        keyExtractor={({ Id }) => Id}
        renderItem={({ item, index }) => (
          <MediaCard
            item={item}
            variant={variant}
            onPress={() => onSelect(item)}
            // Only when handled: with a handler, holding OK no longer counts as a press.
            onLongPress={onLongPress && (() => onLongPress(item))}
            onFocus={onFocus}
            hasTVPreferredFocus={autoFocus && index === 0}
            snapOffset={space.gutter}
            selected={item.Id === selectedId}
            withinSeries={withinSeries}
          />
        )}
        initialScrollIndex={initialIndex}
        getItemLayout={(_, index) => ({ length: stride, offset: space.gutter + stride * index, index })}
        snapToAlignment="item"
        scrollAnimationDuration={motion.scroll}
        contentContainerStyle={styles.content}
        showsHorizontalScrollIndicator={false}
        initialNumToRender={8}
        windowSize={5}
        removeClippedSubviews
      />
      </TVFocusGuideView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginBottom: space.lg },
  title: { marginLeft: space.gutter, marginBottom: space.sm },
  content: { paddingHorizontal: space.gutter, paddingVertical: space.sm, gap: space.md },
});
