import { StyleSheet, TVFocusGuideView } from 'react-native';

import { Button } from '@/components/button';
import { space } from '@/theme';

type Props = {
  playing: boolean;
  skipLabel: string | undefined;
  onPrevious: (() => void) | undefined;
  onNext: (() => void) | undefined;
  onTogglePlay: () => void;
  onTracks: () => void;
  onSkip: () => void;
};

/** Focus is trapped so left/right move between buttons instead of leaving the player. */
export function ControlBar({ playing, skipLabel, onPrevious, onNext, onTogglePlay, onTracks, onSkip }: Props) {
  return (
    <TVFocusGuideView style={styles.bar} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
      {onPrevious ? <Button icon="play-skip-back" onPress={onPrevious} /> : null}
      <Button icon={playing ? 'pause' : 'play'} onPress={onTogglePlay} hasTVPreferredFocus />
      {onNext ? <Button icon="play-skip-forward" onPress={onNext} /> : null}
      <Button icon="chatbox-ellipses-outline" label="Ljud & text" onPress={onTracks} />
      {skipLabel ? <Button icon="play-forward" label={skipLabel} onPress={onSkip} /> : null}
    </TVFocusGuideView>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
});
