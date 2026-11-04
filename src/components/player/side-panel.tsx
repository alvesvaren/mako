import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, Text } from 'react-native';

import { colors, motion, radius, space } from '@/theme';

/** Slides in from the right, on the native driver. */
function useSlideIn() {
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: motion.fade, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [progress]);
  return { opacity: progress, transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [space.xl, 0] }) }] };
}

/** The dark sheet the player's menus slide in on, along the right edge. */
export function SidePanel({ width, children }: { width: number; children: ReactNode }) {
  const slide = useSlideIn();
  return <Animated.View style={[styles.panel, { width }, slide]}>{children}</Animated.View>;
}

/** A small upper-case label over a column or section. */
export function PanelHeading({ children }: { children: string }) {
  return <Text style={styles.heading}>{children}</Text>;
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(14,14,18,0.94)',
    borderTopLeftRadius: radius.lg,
    borderBottomLeftRadius: radius.lg,
  },
  heading: {
    color: colors.textFaint,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: space.sm,
    paddingHorizontal: space.md,
  },
});
