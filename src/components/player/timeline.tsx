import { useState, type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatClock } from '@/lib/format';
import type { Segment } from '@/lib/jellyfin/library';
import { colors, space, type } from '@/theme';

export type TimelineRef = ComponentRef<typeof Pressable> & { requestTVFocus?: () => void };

type Props = {
  ref?: Ref<TimelineRef>;
  position: number;
  duration: number;
  segments: Segment[];
  /** Highlights the time while the user is choosing a position. */
  scrubbing: boolean;
  onPress: () => void;
  onFocus: () => void;
  hasTVPreferredFocus?: boolean;
};

/** The seek bar. While focused, left/right scrub (handled by the player) and select toggles playback. */
export function Timeline({ ref, position, duration, segments, scrubbing, onPress, onFocus, hasTVPreferredFocus }: Props) {
  const [focused, setFocused] = useState(false);
  const percent = (seconds: number) => `${duration ? Math.min(100, Math.max(0, (seconds / duration) * 100)) : 0}%` as const;

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      onFocus={() => {
        setFocused(true);
        onFocus();
      }}
      onBlur={() => setFocused(false)}
      hasTVPreferredFocus={hasTVPreferredFocus}
      style={styles.hitArea}
    >
      <View style={[styles.track, focused && styles.trackFocused]}>
        <View style={[styles.fill, focused && styles.trackFocused, { width: percent(position) }]} />
        {segments.map(({ id, start, end }) => (
          <View key={id} style={[styles.segment, focused && styles.trackFocused, { left: percent(start), width: percent(end - start) }]} />
        ))}
        <View style={[styles.thumb, focused && styles.thumbFocused, { left: percent(position) }]} />
      </View>
      <View style={styles.times}>
        <Text style={[type.caption, (scrubbing || focused) && styles.activeTime]}>{formatClock(position)}</Text>
        <Text style={type.caption}>-{formatClock(duration - position)}</Text>
      </View>
    </Pressable>
  );
}

const TRACK = 4;
const TRACK_FOCUSED = 6;
const THUMB = 8;
const THUMB_FOCUSED = 16;

const styles = StyleSheet.create({
  hitArea: { paddingVertical: space.sm },
  track: { height: TRACK, borderRadius: TRACK_FOCUSED / 2, backgroundColor: 'rgba(255,255,255,0.2)', justifyContent: 'center' },
  trackFocused: { height: TRACK_FOCUSED },
  fill: { position: 'absolute', left: 0, height: TRACK, borderRadius: TRACK_FOCUSED / 2, backgroundColor: colors.accent },
  segment: { position: 'absolute', height: TRACK, backgroundColor: 'rgba(255,255,255,0.55)' },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    marginLeft: -THUMB / 2,
    borderRadius: THUMB / 2,
    backgroundColor: colors.text,
  },
  thumbFocused: { width: THUMB_FOCUSED, height: THUMB_FOCUSED, marginLeft: -THUMB_FOCUSED / 2, borderRadius: THUMB_FOCUSED / 2 },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.sm },
  activeTime: { color: colors.text, fontWeight: '700' },
});
