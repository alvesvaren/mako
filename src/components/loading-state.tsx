import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, Text } from 'react-native';

import { colors, motion, space, type } from '@/theme';

/** Most loads finish before this, and showing a spinner for them only reads as flicker. */
const SHOW_AFTER_MS = 350;

/** A spinner for a first load, laid out like `StateView`. Fades in late so quick loads never flash it. */
export function LoadingState({ label, fill = true }: { label?: string; fill?: boolean }) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const animation = Animated.timing(opacity, { toValue: 1, delay: SHOW_AFTER_MS, duration: motion.fade, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [opacity]);

  return (
    <Animated.View style={[styles.base, fill && styles.fill, { opacity }]}>
      <ActivityIndicator color={colors.accent} />
      {label ? <Text style={type.meta}>{label}</Text> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl },
  fill: { flex: 1, justifyContent: 'center' },
});
