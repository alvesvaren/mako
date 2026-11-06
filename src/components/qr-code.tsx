import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { ALIGNMENT_SIZE, FINDER_SIZE, qrLayout } from '@/lib/qr';
import { colors } from '@/theme';

/** Light modules around the code, inside the card: scanners need a light border to find it. */
const QUIET_MODULES = 2;
/** Dots are a little smaller than a module, so neighbours read as separate circles. */
const DOT_SCALE = 0.86;
const INK = colors.bg;

type Props = { value: string; size: number };

/**
 * A QR code of round dots with rounded finder and alignment patterns, in black on a light card scanners can read
 * from across a room. Drawn once with plain views and flattened into one texture.
 */
export function QrCode({ value, size }: Props) {
  const layout = useMemo(() => qrLayout(value), [value]);
  const unit = size / (layout.size + QUIET_MODULES * 2);
  const at = (modules: number) => (QUIET_MODULES + modules) * unit;
  const dot = unit * DOT_SCALE;
  const offset = (unit - dot) / 2;

  return (
    <View style={[styles.card, { width: size, height: size, borderRadius: unit * 3 }]} renderToHardwareTextureAndroid>
      {layout.dots.map(({ row, col }) => (
        <View
          key={`${row}:${col}`}
          style={[styles.ink, { left: at(col) + offset, top: at(row) + offset, width: dot, height: dot, borderRadius: dot / 2 }]}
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
      {layout.alignments.map(({ row, col }) => (
        <View
          key={`alignment-${row}:${col}`}
          style={[
            styles.finder,
            { left: at(col), top: at(row), width: ALIGNMENT_SIZE * unit, height: ALIGNMENT_SIZE * unit, borderWidth: unit, borderRadius: unit * 1.6 },
          ]}
        >
          <View style={[styles.eye, { width: dot, height: dot, borderRadius: dot / 2 }]} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.text, overflow: 'hidden' },
  ink: { position: 'absolute', backgroundColor: INK },
  finder: { position: 'absolute', borderColor: INK, alignItems: 'center', justifyContent: 'center' },
  eye: { backgroundColor: INK },
});
