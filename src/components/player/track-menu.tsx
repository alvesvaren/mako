import { ScrollView, StyleSheet, Text, TVFocusGuideView } from 'react-native';

import { Button } from '@/components/button';
import { radius, space, type } from '@/theme';

import type { Tracks } from './hooks';

type Props = { tracks: Tracks; onClose: () => void };

export function TrackMenu({ tracks: { audio, subtitles, selection, select }, onClose }: Props) {
  const subtitleOn = subtitles.some(({ index }) => index === selection?.subtitle);

  return (
    <TVFocusGuideView style={styles.menu} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={type.section}>Ljud</Text>
        {audio.map((track, position) => (
          <Button
            key={track.index}
            label={track.label}
            selected={track.index === selection?.audio}
            hasTVPreferredFocus={track.index === selection?.audio || (selection?.audio == null && position === 0)}
            onPress={() => {
              select('audio', track);
              onClose();
            }}
          />
        ))}
        <Text style={[type.section, styles.heading]}>Undertexter</Text>
        <Button
          label="Av"
          selected={!subtitleOn}
          onPress={() => {
            select('subtitle', null);
            onClose();
          }}
        />
        {subtitles.map((track) => (
          <Button
            key={track.index}
            label={track.label}
            selected={track.index === selection?.subtitle}
            onPress={() => {
              select('subtitle', track);
              onClose();
            }}
          />
        ))}
      </ScrollView>
    </TVFocusGuideView>
  );
}

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: 320,
    backgroundColor: 'rgba(17,17,21,0.96)',
    borderTopLeftRadius: radius.lg,
    borderBottomLeftRadius: radius.lg,
  },
  content: { padding: space.lg, gap: space.sm, alignItems: 'flex-start' },
  heading: { marginTop: space.md },
});
