import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { t } from '@/i18n';
import type { PlayMethod } from '@/lib/playback-info';
import { space } from '@/theme';

import { PlaybackBadge } from './playback-badge';

type Props = {
  playing: boolean;
  delivery: PlayMethod;
  onPrevious: (() => void) | undefined;
  onNext: (() => void) | undefined;
  onTogglePlay: () => void;
  onTracks: () => void;
  onInfo: () => void;
  onFocus: () => void;
};

export function ControlBar({ playing, delivery, onPrevious, onNext, onTogglePlay, onTracks, onInfo, onFocus }: Props) {
  return (
    <View style={styles.bar}>
      {onPrevious ? <Button icon="play-skip-back" onPress={onPrevious} onFocus={onFocus} /> : null}
      <Button icon={playing ? 'pause' : 'play'} onPress={onTogglePlay} onFocus={onFocus} />
      {onNext ? <Button icon="play-skip-forward" onPress={onNext} onFocus={onFocus} /> : null}
      <Button icon="chatbox-ellipses-outline" label={t.player.tracksButton} onPress={onTracks} onFocus={onFocus} />
      {/* In the bottom-right corner, one press right of the track button. */}
      <View style={styles.spacer} />
      <PlaybackBadge delivery={delivery} onPress={onInfo} onFocus={onFocus} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
  spacer: { flex: 1 },
});
