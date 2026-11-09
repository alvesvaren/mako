import { useQuery } from '@tanstack/react-query';
import { useEventListener } from 'expo';
import type { VideoPlayer } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { subtitleQueries, textAt, type Cue } from '@/lib/subtitles';

const TICK_MS = 100;
/** The player reports its time twice a second; never extrapolate further than that from a report. */
const MAX_EXTRAPOLATION_S = 0.6;

type Anchor = { time: number; at: number; playing: boolean; rate: number };

/** Playback time now, counted on from the player's last time report at the current speed. */
function estimate({ time, at, playing, rate }: Anchor) {
  return playing ? time + Math.min(MAX_EXTRAPOLATION_S, (Date.now() - at) / 1000) * rate : time;
}

/**
 * Follows playback time between the player's time reports. Reading `currentTime` directly blocks on
 * the UI thread, too costly ten times a second on the TV.
 */
function usePlaybackAnchor(player: VideoPlayer) {
  // Lazily, so the blocking read happens once rather than on every render.
  const [initial] = useState<Anchor>(() => ({ time: player.currentTime, at: Date.now(), playing: player.playing, rate: player.playbackRate }));
  const anchorRef = useRef(initial);
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    anchorRef.current = { ...anchorRef.current, time: currentTime, at: Date.now() };
  });
  useEventListener(player, 'playingChange', ({ isPlaying }) => {
    anchorRef.current = { ...anchorRef.current, time: estimate(anchorRef.current), at: Date.now(), playing: isPlaying };
  });
  useEventListener(player, 'playbackRateChange', ({ playbackRate }) => {
    anchorRef.current = { ...anchorRef.current, time: estimate(anchorRef.current), at: Date.now(), rate: playbackRate };
  });
  return anchorRef;
}

function useCueText(player: VideoPlayer, cues: Cue[] | undefined) {
  const anchorRef = usePlaybackAnchor(player);
  const [text, setText] = useState('');
  useEffect(() => {
    if (!cues) return;
    const timer = setInterval(() => setText(textAt(cues, estimate(anchorRef.current))), TICK_MS);
    return () => clearInterval(timer);
  }, [cues, anchorRef]);
  return text;
}

type Props = {
  player: VideoPlayer;
  url: string;
  /** Lifted above the player controls while they are shown. */
  raised: boolean;
};

/** Draws a text subtitle file over the video, for subtitles the player cannot show itself. */
export function SubtitleOverlay({ player, url, raised }: Props) {
  const { data: cues } = useQuery(subtitleQueries.cues(url));
  const text = useCueText(player, cues);
  if (!text) return null;

  return (
    <View style={[styles.overlay, raised && styles.raised]} pointerEvents="none">
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', left: '10%', right: '10%', bottom: 36, alignItems: 'center' },
  raised: { bottom: 170 },
  text: {
    color: '#fff',
    fontSize: 24,
    lineHeight: 31,
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.95)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 4,
  },
});
