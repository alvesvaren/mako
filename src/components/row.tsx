import { Fragment, type ReactElement } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';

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
  /** A card in the row took focus. */
  onFocus?: (item: BaseItem) => void;
  /** A card in the row lost focus. */
  onBlur?: (item: BaseItem) => void;
  autoFocus?: boolean;
  /** Where this row lands when one of its cards takes focus. */
  snapOffset?: number;
  /** Starts scrolled to this card. */
  initialIndex?: number;
  /** The card drawn as the current one. */
  selectedId?: string;
  /** The episodes of one series: cards leave out the series name. */
  withinSeries?: boolean;
  /** Artwork only, for a screen that shows the focused title's name elsewhere. */
  untitled?: boolean;
  /** See `CardRow`. */
  short?: boolean;
};

export const ROW_SNAP_OFFSET = space.lg;

export function Row({ title, items = [], variant, onSelect, onLongPress, onFocus, onBlur, autoFocus, snapOffset, initialIndex, selectedId, withinSeries, untitled, short }: Props) {
  return (
    <CardRow
      title={title}
      data={items}
      variant={variant}
      keyOf={({ Id }) => Id}
      snapOffset={snapOffset}
      initialIndex={initialIndex}
      short={short}
      renderCard={(item, index) => (
        <MediaCard
          item={item}
          variant={variant}
          onPress={() => onSelect(item)}
          // Only when handled: with a handler, holding OK no longer counts as a press.
          onLongPress={onLongPress && (() => onLongPress(item))}
          onFocus={onFocus && (() => onFocus(item))}
          onBlur={onBlur && (() => onBlur(item))}
          hasTVPreferredFocus={autoFocus && index === 0}
          snapOffset={space.gutter}
          selected={item.Id === selectedId}
          withinSeries={withinSeries}
          untitled={untitled}
        />
      )}
    />
  );
}

type CardRowProps<T> = {
  title: string;
  data: T[];
  variant: keyof typeof cardSize;
  keyOf: (item: T) => string;
  /** One card, with `snapOffset={space.gutter}` so it scrolls into place like the others. */
  renderCard: (item: T, index: number) => ReactElement;
  snapOffset?: number;
  initialIndex?: number;
  /**
   * Never holds more than a few dozen cards, so all of them can stay mounted. A windowed list would mount
   * them all anyway and still spend JS time on every scroll deciding so. Must not change for a mounted row.
   */
  short?: boolean;
};

/** A titled, horizontally scrolling row of cards of one size. Renders nothing when empty. */
export function CardRow<T>({ title, data, variant, keyOf, renderCard, snapOffset = ROW_SNAP_OFFSET, initialIndex, short }: CardRowProps<T>) {
  if (!data.length) return null;
  const stride = cardSize[variant].width + space.md;
  const scrolling = {
    horizontal: true,
    snapToAlignment: 'item',
    scrollAnimationDuration: motion.scroll,
    contentContainerStyle: styles.content,
    showsHorizontalScrollIndicator: false,
    removeClippedSubviews: true,
  } as const;

  return (
    <View style={styles.row} scrollSnapOffset={snapOffset}>
      <Text role="heading" style={[type.section, styles.title]}>
        {title}
      </Text>
      {/* Pressing past either end stays put instead of Android jumping to the nearest view elsewhere, often a row above. */}
      <TVFocusGuideView trapFocusLeft trapFocusRight>
      {short ? (
        <ScrollView {...scrolling}>{data.map((item, index) => <Fragment key={keyOf(item)}>{renderCard(item, index)}</Fragment>)}</ScrollView>
      ) : (
        <FlatList
          {...scrolling}
          data={data}
          keyExtractor={keyOf}
          renderItem={({ item, index }) => renderCard(item, index)}
          initialScrollIndex={initialIndex}
          getItemLayout={(_, index) => ({ length: stride, offset: space.gutter + stride * index, index })}
          initialNumToRender={8}
          windowSize={5}
        />
      )}
      </TVFocusGuideView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { marginBottom: space.lg },
  title: { marginLeft: space.gutter, marginBottom: space.sm },
  content: { paddingHorizontal: space.gutter, paddingVertical: space.sm, gap: space.md },
});
