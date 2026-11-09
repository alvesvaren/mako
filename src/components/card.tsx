import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Animated, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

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
  /** Unwatched episodes left in a series or season, shown where the watched mark goes. */
  unwatched?: number;
  badge?: string;
  /** The current one among its siblings, such as the episode being viewed. Outlined in the accent colour. */
  selected?: boolean;
  /** Not in the library yet, such as a requested title: faded artwork and title. */
  pending?: boolean;
  /** Artwork only: the title still names the card to screen readers and stands in for missing artwork. */
  untitled?: boolean;
  onPress: () => void;
  /** Holding OK on the remote. */
  onLongPress?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  hasTVPreferredFocus?: boolean;
  /** Where the focused card lands inside its scroll view (TV snap scrolling). */
  snapOffset?: number;
};

/** How far into a title the user is, 0–100, as a thin bar. */
export function ProgressBar({ progress, style }: { progress: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.track, style]}>
      <View style={[styles.fill, { width: `${progress}%` }]} />
    </View>
  );
}

export function Card({ id, variant, imageUri, title, subtitle, progress = 0, watched, unwatched, badge, selected, pending, untitled, onPress, onLongPress, onFocus, onBlur, hasTVPreferredFocus, snapOffset }: CardProps) {
  const { focused, scale, onFocus: focusScale, onBlur: blurScale } = useFocusScale();
  const size = cardSize[variant];

  return (
    <View style={{ width: size.width }} scrollSnapOffset={snapOffset}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Pressable
          onPress={onPress}
          onLongPress={onLongPress}
          onFocus={() => {
            focusScale();
            onFocus?.();
          }}
          onBlur={() => {
            blurScale();
            onBlur?.();
          }}
          hasTVPreferredFocus={hasTVPreferredFocus}
          role="button"
          aria-label={title ?? undefined}
          aria-selected={selected}
          style={[styles.frame, size, selected && styles.selected, focused && styles.focused]}
        >
          {imageUri ? (
            <Image source={imageUri} style={[StyleSheet.absoluteFill, pending && styles.pendingImage]} contentFit="cover" recyclingKey={id} cachePolicy="memory-disk" transition={120} />
          ) : (
            <Text style={[type.caption, styles.fallback]} numberOfLines={3}>
              {title}
            </Text>
          )}
          {progress > 0 && progress < 100 ? <ProgressBar progress={progress} style={styles.progress} /> : null}
          {watched ? (
            <Ionicons name="checkmark-circle" size={16} color={colors.accent} style={styles.watched} />
          ) : unwatched ? (
            <View style={styles.count}>
              <Text style={styles.countText}>{unwatched}</Text>
            </View>
          ) : null}
          {badge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          ) : null}
        </Pressable>
      </Animated.View>
      {untitled ? null : (
        <>
          <Text style={[type.caption, styles.title, pending && styles.titlePending, selected && styles.titleSelected, focused && styles.titleFocused]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[type.caption, styles.subtitle]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </>
      )}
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
  pendingImage: { opacity: 0.35 },
  fallback: { padding: space.sm, textAlign: 'center' },
  progress: { position: 'absolute', left: 6, right: 6, bottom: 6 },
  track: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)' },
  fill: { height: 3, borderRadius: 2, backgroundColor: colors.accent },
  watched: { position: 'absolute', top: 5, right: 5 },
  count: {
    position: 'absolute',
    top: 5,
    right: 5,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { color: colors.text, fontSize: 10, fontWeight: '700' },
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
