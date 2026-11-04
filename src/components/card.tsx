import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { useFocusScale } from '@/hooks/motion';
import { cardSize, colors, radius, space, type } from '@/theme';

export type CardProps = {
  id: string;
  variant: keyof typeof cardSize;
  imageUri: string | undefined;
  title: string | null | undefined;
  subtitle?: string;
  /** 0–100; a bar is drawn only while in progress. */
  progress?: number;
  watched?: boolean;
  badge?: string;
  /** The current one among its siblings, such as the episode being viewed. Outlined in the accent colour. */
  selected?: boolean;
  /** Not in the library yet, such as a requested title: faded artwork in a dashed frame. */
  pending?: boolean;
  onPress: () => void;
  onFocus?: () => void;
  hasTVPreferredFocus?: boolean;
  /** Where the focused card lands inside its scroll view (TV snap scrolling). */
  snapOffset?: number;
};

export function Card({ id, variant, imageUri, title, subtitle, progress = 0, watched, badge, selected, pending, onPress, onFocus, hasTVPreferredFocus, snapOffset }: CardProps) {
  const { focused, scale, onFocus: focusScale, onBlur } = useFocusScale();
  const size = cardSize[variant];

  return (
    <View style={{ width: size.width }} scrollSnapOffset={snapOffset}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Pressable
          onPress={onPress}
          onFocus={() => {
            focusScale();
            onFocus?.();
          }}
          onBlur={onBlur}
          hasTVPreferredFocus={hasTVPreferredFocus}
          style={[styles.frame, size, pending && styles.pendingFrame, selected && styles.selected, focused && styles.focused]}
        >
          {imageUri ? (
            <Image source={imageUri} style={[StyleSheet.absoluteFill, pending && styles.pendingImage]} contentFit="cover" recyclingKey={id} cachePolicy="memory-disk" transition={120} />
          ) : (
            <Text style={[type.caption, styles.fallback]} numberOfLines={3}>
              {title}
            </Text>
          )}
          {progress > 0 && progress < 100 ? (
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${progress}%` }]} />
            </View>
          ) : null}
          {watched ? <Ionicons name="checkmark-circle" size={16} color={colors.accent} style={styles.watched} /> : null}
          {badge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          ) : null}
        </Pressable>
      </Animated.View>
      <Text style={[type.caption, styles.title, pending && styles.titlePending, selected && styles.titleSelected, focused && styles.titleFocused]} numberOfLines={1}>
        {title}
      </Text>
      {subtitle ? (
        <Text style={[type.caption, styles.subtitle]} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    justifyContent: 'center',
  },
  selected: { borderColor: colors.accent },
  focused: { borderColor: colors.focusRing },
  pendingFrame: { borderStyle: 'dashed', borderColor: colors.textFaint, backgroundColor: colors.bg },
  pendingImage: { opacity: 0.35 },
  fallback: { padding: space.sm, textAlign: 'center' },
  track: { position: 'absolute', left: 6, right: 6, bottom: 6, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)' },
  fill: { height: 3, borderRadius: 2, backgroundColor: colors.accent },
  watched: { position: 'absolute', top: 5, right: 5 },
  badge: {
    position: 'absolute',
    left: 6,
    top: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(11,11,13,0.85)',
  },
  badgeText: { color: colors.text, fontSize: 9, fontWeight: '600' },
  title: { marginTop: space.sm, color: colors.textDim },
  titlePending: { color: colors.textFaint },
  titleSelected: { color: colors.accent },
  titleFocused: { color: colors.text },
  subtitle: { color: colors.textFaint },
});
