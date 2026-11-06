import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FINDER_SIZE, qrLayout } from '@/lib/qr';
import { colors } from '@/theme';

/** Light modules around the code, inside the card: scanners need a light border to find it. */
const QUIET_MODULES = 2;
/** Pills are a little thinner than a module, so the rows read as dots rather than a solid block. */
const PILL_INSET = 0.08;
const INK = colors.bg;

type Props = { value: string; size: number };

/**
 * A QR code in the app's own look: rounded dots, finder eyes with the accent in their centre, and the
 * mako mark in the middle, on a light card scanners can read from across a room.
 * Drawn once with plain views and flattened into one texture, so it costs nothing after mounting.
 */
export function QrCode({ value, size }: Props) {
  const layout = useMemo(() => qrLayout(value), [value]);
  const unit = size / (layout.size + QUIET_MODULES * 2);
  const at = (modules: number) => (QUIET_MODULES + modules) * unit;
  const inset = unit * PILL_INSET;
  const badge = layout.badge.length * unit - unit;

  return (
    <View style={[styles.card, { width: size, height: size, borderRadius: unit * 3 }]} renderToHardwareTextureAndroid>
      {layout.runs.map(({ row, col, length }) => (
        <View
          key={`${row}:${col}`}
          style={[
            styles.ink,
            { left: at(col) + inset, top: at(row) + inset, width: length * unit - inset * 2, height: unit - inset * 2, borderRadius: unit / 2 },
          ]}
        />
      ))}
      {layout.finders.map(({ row, col }) => (
        <View
          key={`finder-${row}:${col}`}
          style={[
            styles.finder,
            { left: at(col), top: at(row), width: FINDER_SIZE * unit, height: FINDER_SIZE * unit, borderWidth: unit, borderRadius: unit * 2.2 },
          ]}
        >
          <View style={[styles.eye, { width: unit * 3, height: unit * 3, borderRadius: unit }]} />
        </View>
      ))}
      <View
        style={[
          styles.badge,
          { left: at(layout.badge.start) + unit / 2, top: at(layout.badge.start) + unit / 2, width: badge, height: badge, borderRadius: unit * 1.6 },
        ]}
      >
        <Text style={[styles.mark, { fontSize: badge * 0.5 }]}>
          m<Text style={{ color: colors.accent }}>.</Text>
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.text, overflow: 'hidden' },
  ink: { position: 'absolute', backgroundColor: INK },
  finder: { position: 'absolute', borderColor: INK, alignItems: 'center', justifyContent: 'center' },
  eye: { backgroundColor: colors.accent },
  badge: { position: 'absolute', backgroundColor: INK, alignItems: 'center', justifyContent: 'center' },
  mark: { color: colors.text, fontWeight: '700', includeFontPadding: false },
});
