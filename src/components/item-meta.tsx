import Ionicons from '@expo/vector-icons/Ionicons';
import { Fragment } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { formatRating, formatRuntime } from '@/lib/format';
import { episodeLabel, type BaseItem } from '@/lib/jellyfin/api';
import { colors, space, type } from '@/theme';

/** One line of facts about a title: rating, year or episode, age rating, runtime and genres. */
export function ItemMeta({ item }: { item: BaseItem }) {
  const parts = [
    // Not through Intl: a year is not grouped like a number ("2 024").
    item.Type === 'Episode' ? episodeLabel(item) : item.ProductionYear?.toString(),
    item.OfficialRating,
    formatRuntime(item.RunTimeTicks),
    item.Genres?.slice(0, 3).join(', '),
  ].filter(Boolean);

  return (
    <View style={styles.row}>
      {item.CommunityRating ? (
        <>
          <Ionicons name="star" size={12} color={colors.accent} />
          <Text style={type.meta}>{formatRating(item.CommunityRating)}</Text>
          <Text style={type.meta}>·</Text>
        </>
      ) : null}
      {parts.map((part, index) => (
        <Fragment key={part}>
          {index ? <Text style={type.meta}>·</Text> : null}
          <Text style={type.meta}>{part}</Text>
        </Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2, flexWrap: 'wrap' },
});
