import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { t } from '@/i18n';
import { colors, motion } from '@/theme';

/** Most loads finish before this, and showing nothing beats a spinner that blinks on and off. */
const DELAY_MS = 400;

type Props = {
  /** Fills the screen; otherwise takes `style`, e.g. the height of what it stands in for. */
  fill?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** A quiet spinner that only fades in once a load is taking a while, so fast loads never flash. */
export function LoadingState({ fill, style }: Props) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const fadeIn = Animated.timing(opacity, { toValue: 1, delay: DELAY_MS, duration: motion.fade, useNativeDriver: true });
    fadeIn.start();
    return () => fadeIn.stop();
  }, [opacity]);

  return (
    <Animated.View style={[styles.base, fill && styles.fill, style, { opacity }]} accessibilityLabel={t.common.loading}>
      <ActivityIndicator color={colors.textFaint} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
});
