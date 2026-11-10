import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { formatRating, formatRuntime } from '@/lib/format';
import { episodeLabel, type BaseItem } from '@/lib/jellyfin/api';
import { colors, space, type } from '@/theme';

/** Half an em on each side of the dot. */
const SEPARATOR = ' · ';

/**
 * One line of facts about a title: rating, year or episode, age rating, runtime and genres.
 * A single text, so that a new title updates it. Text views are slow to create on a TV, and home changes
 * this line whenever focus comes to rest.
 */
export function ItemMeta({ item }: { item: BaseItem }) {
  const facts = [
    item.CommunityRating ? formatRating(item.CommunityRating) : undefined,
    // Not through Intl: a year is not grouped like a number ("2 024").
    item.Type === 'Episode' ? episodeLabel(item) : item.ProductionYear?.toString(),
    item.OfficialRating,
    formatRuntime(item.RunTimeTicks),
    item.Genres?.slice(0, 3).join(', '),
  ]
    .filter(Boolean)
    .join(SEPARATOR);

  return (
    <View style={styles.row}>
      {item.CommunityRating ? <Ionicons name="star" size={12} color={colors.accent} /> : null}
      <Text style={[type.meta, styles.facts]}>{facts}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
  facts: { flexShrink: 1 },
});
