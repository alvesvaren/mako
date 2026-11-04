import Ionicons from '@expo/vector-icons/Ionicons';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';

import { useFocusScale } from '@/hooks/motion';
import type { PlayMethod } from '@/lib/playback-info';
import { colors, radius, space } from '@/theme';

import { METHOD_NAMES } from './describe';

type Props = { delivery: PlayMethod; onPress: () => void; onFocus: () => void };

/** How the stream is delivered, in small print at the end of the control bar; opens the details. */
export function PlaybackBadge({ delivery, onPress, onFocus }: Props) {
  const focus = useFocusScale();
  const { focused, scale, onBlur } = focus;
  const color = focused ? colors.bg : colors.textDim;

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={onPress}
        onFocus={() => {
          focus.onFocus();
          onFocus();
        }}
        onBlur={onBlur}
        style={[styles.badge, focused && styles.focused]}
      >
        <Ionicons name="information-circle-outline" size={14} color={color} />
        <Text style={[styles.label, { color }]}>{METHOD_NAMES[delivery]}</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    height: 28,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  focused: { backgroundColor: colors.text },
  label: { fontSize: 11, fontWeight: '600' },
});
