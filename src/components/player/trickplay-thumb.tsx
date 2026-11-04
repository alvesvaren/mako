import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import type { Trickplay } from '@/lib/jellyfin/trickplay';
import { colors, radius } from '@/theme';

/** Display width; Jellyfin's default 320 px thumbnails at the TV's 2× density. */
export const THUMB_WIDTH = 160;

/** The seek thumbnail for `seconds`, cut out of its tile sheet. */
export function TrickplayThumb({ trickplay, seconds }: { trickplay: Trickplay; seconds: number }) {
  const { info } = trickplay;
  const { uri, columns, rows, column, row } = trickplay.frameAt(seconds);
  const height = (info.Height / info.Width) * THUMB_WIDTH;

  return (
    <View style={[styles.frame, { width: THUMB_WIDTH, height }]}>
      <Image
        source={uri}
        cachePolicy="memory-disk"
        contentFit="fill"
        transition={0}
        style={{ position: 'absolute', width: columns * THUMB_WIDTH, height: rows * height, left: -column * THUMB_WIDTH, top: -row * height }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden', borderRadius: radius.sm, borderWidth: 2, borderColor: colors.text, backgroundColor: '#000' },
});
