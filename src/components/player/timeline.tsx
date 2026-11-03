import { StyleSheet, Text, View } from 'react-native';

import { formatClock } from '@/lib/format';
import type { Segment } from '@/lib/jellyfin/library';
import { colors, space, type } from '@/theme';

type Props = {
  position: number;
  duration: number;
  segments: Segment[];
  /** Enlarges the thumb while the user is choosing a position. */
  scrubbing: boolean;
};

export function Timeline({ position, duration, segments, scrubbing }: Props) {
  const percent = (seconds: number) => `${duration ? Math.min(100, Math.max(0, (seconds / duration) * 100)) : 0}%` as const;

  return (
    <View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: percent(position) }]} />
        {segments.map(({ id, start, end }) => (
          <View key={id} style={[styles.segment, { left: percent(start), width: percent(end - start) }]} />
        ))}
        <View style={[styles.thumb, scrubbing && styles.thumbActive, { left: percent(position) }]} />
      </View>
      <View style={styles.times}>
        <Text style={[type.caption, scrubbing && styles.scrubTime]}>{formatClock(position)}</Text>
        <Text style={type.caption}>-{formatClock(duration - position)}</Text>
      </View>
    </View>
  );
}

const TRACK = 4;
const THUMB = 10;
const THUMB_ACTIVE = 14;

const styles = StyleSheet.create({
  track: { height: TRACK, borderRadius: TRACK / 2, backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'center' },
  fill: { position: 'absolute', left: 0, height: TRACK, borderRadius: TRACK / 2, backgroundColor: colors.accent },
  segment: { position: 'absolute', height: TRACK, backgroundColor: 'rgba(255,255,255,0.55)' },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    marginLeft: -THUMB / 2,
    borderRadius: THUMB / 2,
    backgroundColor: colors.text,
  },
  thumbActive: { width: THUMB_ACTIVE, height: THUMB_ACTIVE, marginLeft: -THUMB_ACTIVE / 2, borderRadius: THUMB_ACTIVE / 2 },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.sm },
  scrubTime: { color: colors.text, fontWeight: '700' },
});
