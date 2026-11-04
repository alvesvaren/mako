import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { t } from '@/i18n';
import { colors, motion, space, type } from '@/theme';

/** Most loads finish before this, and showing a spinner for them only reads as flicker. */
const SHOW_AFTER_MS = 350;

type Props = {
  label?: string;
  /** Fills the screen and centers, laid out like `StateView`; otherwise sits inline. */
  fill?: boolean;
  /** E.g. the height of what it stands in for, so the layout doesn't jump when content arrives. */
  style?: StyleProp<ViewStyle>;
};

/** A quiet spinner for a first load. Fades in late so quick loads never flash it. */
export function LoadingState({ label, fill = false, style }: Props) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const animation = Animated.timing(opacity, { toValue: 1, delay: SHOW_AFTER_MS, duration: motion.fade, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [opacity]);

  return (
    <Animated.View style={[styles.base, fill && styles.fill, style, { opacity }]} accessibilityLabel={label ?? t.common.loading}>
      <ActivityIndicator color={colors.accent} />
      {label ? <Text style={type.meta}>{label}</Text> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingVertical: space.xl },
  fill: { flex: 1 },
});
