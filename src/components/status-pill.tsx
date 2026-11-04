import Ionicons from '@expo/vector-icons/Ionicons';
import { usePathname } from 'expo-router';
import { Animated, StyleSheet, Text } from 'react-native';

import { useFade } from '@/hooks/motion';
import { t } from '@/i18n';
import { useOnline } from '@/lib/network';
import { colors, radius, space } from '@/theme';

import type { IconName } from './button';

type StatusPillProps = { icon: IconName; label: string; visible: boolean };

/**
 * A small notice in the bottom-right corner, for problems that should not cover content: offline,
 * or showing what loaded earlier because a refresh failed. Never focusable.
 */
export function StatusPill({ icon, label, visible }: StatusPillProps) {
  const { mounted, opacity } = useFade(visible);
  if (!mounted) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.pill, { opacity }]}>
      <Ionicons name={icon} size={13} color={colors.textDim} />
      <Text style={styles.label}>{label}</Text>
    </Animated.View>
  );
}

/** Shown on every screen while the OS reports no network, except over the video player. */
export function OfflinePill() {
  const online = useOnline();
  const inPlayer = usePathname().startsWith('/player');
  return <StatusPill icon="cloud-offline-outline" label={t.states.offlineBadge} visible={!online && !inPlayer} />;
}

const styles = StyleSheet.create({
  pill: {
    position: 'absolute',
    right: space.gutter,
    bottom: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    paddingHorizontal: space.md,
    paddingVertical: space.xs + 1,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(34,34,40,0.92)',
  },
  label: { color: colors.textDim, fontSize: 11, fontWeight: '600' },
});
