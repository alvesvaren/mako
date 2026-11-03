import { useEvent } from 'expo';
import type { AudioTrack, SubtitleTrack, VideoPlayer } from 'expo-video';
import { ScrollView, StyleSheet, Text, TVFocusGuideView } from 'react-native';

import { Button } from '@/components/button';
import type { Stream } from '@/lib/jellyfin/playback';
import { radius, space, type } from '@/theme';

type Track = AudioTrack | SubtitleTrack;

const sameTrack = (a: Track | null, b: Track | null) => Boolean(a && b && (a.id ?? a.label) === (b.id ?? b.label));

/**
 * The player only knows language and label, so the server's names are used when the
 * track counts line up (both list embedded tracks in container order).
 */
function labelsFor(tracks: Track[], titles: string[]) {
  const useServer = titles.length === tracks.length;
  return tracks.map((track, index) => (useServer ? titles[index] : track.label || track.language || `Spår ${index + 1}`));
}

type Props = { player: VideoPlayer; tracks: Stream['tracks']; onClose: () => void };

export function TrackMenu({ player, tracks, onClose }: Props) {
  const { availableAudioTracks } = useEvent(player, 'availableAudioTracksChange', { availableAudioTracks: player.availableAudioTracks });
  const { availableSubtitleTracks } = useEvent(player, 'availableSubtitleTracksChange', {
    availableSubtitleTracks: player.availableSubtitleTracks,
  });
  const { audioTrack } = useEvent(player, 'audioTrackChange', { audioTrack: player.audioTrack });
  const { subtitleTrack } = useEvent(player, 'subtitleTrackChange', { subtitleTrack: player.subtitleTrack });

  const audioLabels = labelsFor(availableAudioTracks, tracks.audio.titles);
  const subtitleLabels = labelsFor(availableSubtitleTracks, tracks.subtitle.titles);

  return (
    <TVFocusGuideView style={styles.menu} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={type.section}>Ljud</Text>
        {availableAudioTracks.map((track, index) => (
          <Button
            key={track.id ?? index}
            label={audioLabels[index]}
            selected={sameTrack(track, audioTrack)}
            hasTVPreferredFocus={sameTrack(track, audioTrack) || (!audioTrack && index === 0)}
            onPress={() => {
              player.audioTrack = track;
              onClose();
            }}
          />
        ))}
        <Text style={[type.section, styles.heading]}>Undertexter</Text>
        <Button
          label="Av"
          selected={!subtitleTrack}
          onPress={() => {
            player.subtitleTrack = null;
            onClose();
          }}
        />
        {availableSubtitleTracks.map((track, index) => (
          <Button
            key={track.id ?? index}
            label={subtitleLabels[index]}
            selected={sameTrack(track, subtitleTrack)}
            onPress={() => {
              player.subtitleTrack = track;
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
