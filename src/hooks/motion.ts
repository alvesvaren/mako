import { useEffect, useState } from 'react';
import { Animated, Easing } from 'react-native';

import { motion } from '@/theme';

const easeOut = Easing.out(Easing.quad);

/** Scales up while focused. Runs on the native driver so it never waits on JS. */
export function useFocusScale(to: number = motion.focusScale) {
  const [scale] = useState(() => new Animated.Value(1));
  const [focused, setFocused] = useState(false);

  const animate = (toValue: number) =>
    Animated.timing(scale, { toValue, duration: motion.focus, easing: easeOut, useNativeDriver: true }).start();

  return {
    focused,
    scale,
    onFocus: () => {
      setFocused(true);
      animate(to);
    },
    onBlur: () => {
      setFocused(false);
      animate(1);
    },
  };
}

/** Fades content in and out, keeping it mounted until the fade-out finishes. */
export function useFade(visible: boolean, duration: number = motion.fade) {
  const [opacity] = useState(() => new Animated.Value(visible ? 1 : 0));
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    Animated.timing(opacity, { toValue: visible ? 1 : 0, duration, easing: easeOut, useNativeDriver: true }).start(({ finished }) => {
      if (finished && !visible) setMounted(false);
    });
  }, [visible, duration, opacity]);

  return { mounted, opacity };
}
