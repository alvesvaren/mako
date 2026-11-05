import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { Animated, Pressable, StyleSheet, Text } from 'react-native';

import { useFocusScale } from '@/hooks/motion';
import { colors, radius, space } from '@/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

type Props = {
  label?: string;
  icon?: IconName;
  onPress: () => void;
  hasTVPreferredFocus?: boolean;
  selected?: boolean;
  disabled?: boolean;
  onFocus?: () => void;
  /** Read by screen readers in place of a label, for an icon-only button. */
  accessibilityLabel?: string;
};

/** Pill button: quiet until focused, then inverts to white like the Jellyfin TV apps. */
export function Button({ label, icon, onPress, hasTVPreferredFocus, selected, disabled, onFocus, accessibilityLabel }: Props) {
  const focus = useFocusScale();
  const { focused, scale, onBlur } = focus;
  const color = focused ? colors.bg : selected ? colors.accent : colors.text;

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={onPress}
        onFocus={() => {
          focus.onFocus();
          onFocus?.();
        }}
        onBlur={onBlur}
        disabled={disabled}
        hasTVPreferredFocus={hasTVPreferredFocus}
        accessibilityLabel={accessibilityLabel}
        style={[styles.base, !label && styles.iconOnly, selected && styles.selected, focused && styles.focused, disabled && styles.disabled]}
      >
        {icon ? <Ionicons name={icon} size={16} color={color} /> : null}
        {label ? <Text style={[styles.label, { color }]}>{label}</Text> : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 36,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
  },
  iconOnly: { width: 36, paddingHorizontal: 0, justifyContent: 'center' },
  selected: { backgroundColor: colors.accentDim },
  focused: { backgroundColor: colors.text },
  disabled: { opacity: 0.4 },
  label: { fontSize: 13, fontWeight: '600' },
});
