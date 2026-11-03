import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { space } from '@/theme';

type Props = {
  playing: boolean;
  onPrevious: (() => void) | undefined;
  onNext: (() => void) | undefined;
  onTogglePlay: () => void;
  onTracks: () => void;
  onFocus: () => void;
};

export function ControlBar({ playing, onPrevious, onNext, onTogglePlay, onTracks, onFocus }: Props) {
  return (
    <View style={styles.bar}>
      {onPrevious ? <Button icon="play-skip-back" onPress={onPrevious} onFocus={onFocus} /> : null}
      <Button icon={playing ? 'pause' : 'play'} onPress={onTogglePlay} onFocus={onFocus} />
      {onNext ? <Button icon="play-skip-forward" onPress={onNext} onFocus={onFocus} /> : null}
      <Button icon="chatbox-ellipses-outline" label="Ljud & text" onPress={onTracks} onFocus={onFocus} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm },
});
