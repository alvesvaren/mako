import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useEvent, useEventListener } from 'expo';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView, type BufferOptions } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, BackHandler, Pressable, StyleSheet, Text, TVFocusGuideView, useTVEventHandler, View } from 'react-native';

import { Button } from '@/components/button';
import { ControlBar } from '@/components/player/control-bar';
import { usePlaybackReporting, useScrub } from '@/components/player/hooks';
import { Timeline } from '@/components/player/timeline';
import { TrackMenu } from '@/components/player/track-menu';
import { useFade } from '@/hooks/motion';
import { episodeLabel, resumeSeconds, type BaseItem } from '@/lib/jellyfin/api';
import { libraryQueries, type Segment, type SegmentType } from '@/lib/jellyfin/library';
import { playbackQueries, type Stream } from '@/lib/jellyfin/playback';
import { onRemoteCommand } from '@/lib/jellyfin/remote';
import { streamyfinQueries } from '@/lib/streamyfin';
import { colors, radius, space, type } from '@/theme';

const SEEK_BACK_S = 10;
const SEEK_FORWARD_S = 30;
const SEEK_LONG_S = 60;
const OVERLAY_MS = 4000;
/** Hide the skip prompt in a segment's last moments, when skipping would barely help. */
const SEGMENT_TAIL_S = 1;
/** react-native-tvos forwards only key-up presses on Android TV unless key-down events are enabled. */
const KEY_DOWN = '0';

/** Start as soon as a sliver is buffered; the TV's network is fast but its first bytes are not. */
const BUFFER_OPTIONS: BufferOptions = { minBufferForPlayback: 0.5, preferredForwardBufferDuration: 30 };

const SEEK_KEYS: Record<string, number> = {
  left: -SEEK_BACK_S,
  rewind: -SEEK_BACK_S,
  longLeft: -SEEK_LONG_S,
  right: SEEK_FORWARD_S,
  fastForward: SEEK_FORWARD_S,
  longRight: SEEK_LONG_S,
};

const SKIP_LABELS: Record<SegmentType, string> = {
  Intro: 'Hoppa över intro',
  Recap: 'Hoppa över sammanfattning',
  Preview: 'Hoppa över förhandstitt',
  Commercial: 'Hoppa över reklam',
  Outro: 'Hoppa över eftertexter',
  Unknown: 'Hoppa över',
};

type Mode = 'watch' | 'controls' | 'tracks';

export default function PlayerScreen() {
  const { id, start } = useLocalSearchParams<{ id: string; start?: string }>();
  const startSeconds = Number(start ?? 0);
  const { data: item } = useQuery(libraryQueries.item(id));
  const stream = useQuery(playbackQueries.stream(id, startSeconds));

  if (stream.error) return <Failure message={stream.error.message} />;
  if (!stream.data) return <Loading />;
  return <Player key={stream.data.playSessionId ?? stream.data.uri} stream={stream.data} startSeconds={startSeconds} item={item} />;
}

function Loading() {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.accent} />
    </View>
  );
}

function Failure({ message }: { message: string }) {
  return (
    <View style={[styles.center, { gap: space.md }]}>
      <Text style={type.body}>Kunde inte spela upp: {message}</Text>
      <Button label="Tillbaka" onPress={() => router.back()} hasTVPreferredFocus />
    </View>
  );
}

function playEpisode(episode: BaseItem) {
  router.replace({ pathname: '/player/[id]', params: { id: episode.Id, start: String(resumeSeconds(episode)) } });
}

function Player({ stream, startSeconds, item }: { stream: Stream; startSeconds: number; item: BaseItem | undefined }) {
  const player = useVideoPlayer({ uri: stream.uri, headers: stream.headers, contentType: stream.contentType }, (p) => {
    p.timeUpdateEventInterval = 0.5;
    p.bufferOptions = BUFFER_OPTIONS;
    p.currentTime = startSeconds;
    p.play();
  });
  usePlaybackReporting(player, stream, startSeconds);

  const isEpisode = item?.Type === 'Episode' && Boolean(item.SeriesId);
  const { data: adjacent } = useQuery({ ...libraryQueries.adjacentEpisodes(item?.SeriesId ?? '', stream.itemId), enabled: isEpisode });
  const { data: segments = [] } = useQuery(libraryQueries.segments(stream.itemId));
  const { data: settings } = useQuery(streamyfinQueries.settings());
  const skipMode = (segment: Segment) => settings?.skip[segment.type as keyof typeof settings.skip] ?? 'ask';
  const { previous, next } = adjacent ?? {};

  const { currentTime } = useEvent(player, 'timeUpdate', {
    currentTime: startSeconds,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: false });
  const { status, error } = useEvent(player, 'statusChange', { status: player.status });
  const { duration } = useEvent(player, 'sourceLoad', {
    videoSource: null,
    duration: player.duration,
    availableVideoTracks: [],
    availableSubtitleTracks: [],
    availableAudioTracks: [],
  });
  const scrub = useScrub(player, duration);
  const position = scrub.target ?? currentTime;

  const inSegment = (segment: Segment, at: number) => at >= segment.start && at < segment.end - SEGMENT_TAIL_S;
  const promptSegment = segments.find((segment) => skipMode(segment) === 'ask' && inSegment(segment, position));

  const skip = (segment: Segment) => {
    if (segment.type === 'Outro' && next) return playEpisode(next);
    player.currentTime = segment.end;
  };
  const skipLabel = (segment: Segment) => (segment.type === 'Outro' && next ? 'Nästa avsnitt' : SKIP_LABELS[segment.type]);

  const autoSkipped = useRef(new Set<string>());
  useEventListener(player, 'timeUpdate', ({ currentTime: at }) => {
    const segment = segments.find((s) => skipMode(s) === 'auto' && !autoSkipped.current.has(s.id) && inSegment(s, at));
    if (!segment) return;
    autoSkipped.current.add(segment.id);
    skip(segment);
  });
  useEventListener(player, 'playToEnd', () => (next ? playEpisode(next) : router.back()));

  const [mode, setMode] = useState<Mode>('watch');
  const [peek, setPeek] = useState(true);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Shows the chrome and restarts the countdown that hides it again. */
  const poke = () => {
    setPeek(true);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      setPeek(false);
      setMode((current) => (current === 'controls' ? 'watch' : current));
    }, OVERLAY_MS);
  };

  useEffect(() => {
    idleTimer.current = setTimeout(() => setPeek(false), OVERLAY_MS);
    return () => clearTimeout(idleTimer.current);
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (mode === 'watch') return false;
      setMode(mode === 'tracks' ? 'controls' : 'watch');
      return true;
    });
    return () => sub.remove();
  }, [mode]);

  const togglePlay = () => (player.playing ? player.pause() : player.play());

  useTVEventHandler((event) => {
    if (String(event.eventKeyAction) === KEY_DOWN || mode === 'tracks') return;
    poke();
    if (event.eventType === 'playPause') return togglePlay();
    if (mode !== 'watch') return;
    const seek = SEEK_KEYS[event.eventType];
    if (seek) return scrub.by(seek);
    if (event.eventType === 'up' || event.eventType === 'down') setMode('controls');
  });

  useEffect(
    () =>
      onRemoteCommand((command) => {
        if (command.type !== 'playstate') return;
        const actions: Record<string, () => void> = {
          Pause: () => player.pause(),
          Unpause: () => player.play(),
          PlayPause: () => (player.playing ? player.pause() : player.play()),
          Stop: () => router.back(),
          Seek: () => {
            if (command.seekSeconds != null) player.currentTime = command.seekSeconds;
          },
          FastForward: () => player.seekBy(SEEK_FORWARD_S),
          Rewind: () => player.seekBy(-SEEK_BACK_S),
          NextTrack: () => next && playEpisode(next),
          PreviousTrack: () => previous && playEpisode(previous),
        };
        actions[command.command]?.();
      }),
    [player, next, previous],
  );

  const showChrome = mode === 'controls' || (mode === 'watch' && (peek || !isPlaying || scrub.target != null));
  const chrome = useFade(showChrome);
  const pill = useFade(mode === 'watch' && Boolean(promptSegment));

  const title = item?.Type === 'Episode' ? `${item.SeriesName} · ${episodeLabel(item) ?? ''}` : item?.Name;
  const subtitle = item?.Type === 'Episode' ? item.Name : item?.ProductionYear?.toString();

  return (
    <View style={styles.screen}>
      <VideoView player={player} nativeControls={false} contentFit="contain" style={StyleSheet.absoluteFill} />

      {/*
        Android only routes remote keys into React while a view inside it holds focus,
        and moves focus on key-down before the key-up reaches JS, so focus is trapped here.
      */}
      {mode === 'watch' ? (
        <TVFocusGuideView style={StyleSheet.absoluteFill} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
          <Pressable
            style={StyleSheet.absoluteFill}
            hasTVPreferredFocus
            onPress={() => {
              poke();
              if (promptSegment) skip(promptSegment);
              else togglePlay();
            }}
          />
        </TVFocusGuideView>
      ) : null}

      {status === 'loading' ? (
        <View style={[StyleSheet.absoluteFill, styles.center, styles.transparent]}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : null}
      {status === 'error' ? (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Text style={type.body}>{error?.message ?? 'Uppspelningen misslyckades'}</Text>
        </View>
      ) : null}

      {pill.mounted && promptSegment ? (
        <Animated.View style={[styles.pill, { opacity: pill.opacity }]}>
          <Ionicons name="play-forward" size={14} color={colors.bg} />
          <Text style={styles.pillText}>{skipLabel(promptSegment)}</Text>
        </Animated.View>
      ) : null}

      {chrome.mounted ? (
        <Animated.View style={[styles.chrome, { opacity: chrome.opacity }]} pointerEvents="box-none">
          <LinearGradient colors={['transparent', 'rgba(0,0,0,0.88)']} style={styles.gradient}>
            <View style={styles.titleRow}>
              {!isPlaying && status === 'readyToPlay' ? <Ionicons name="pause" size={20} color={colors.text} /> : null}
              <Text style={type.title} numberOfLines={1}>
                {title}
              </Text>
            </View>
            {subtitle ? <Text style={type.meta}>{subtitle}</Text> : null}
            <View style={styles.timeline}>
              <Timeline position={position} duration={duration} segments={segments} scrubbing={scrub.target != null} />
            </View>
            {mode === 'controls' ? (
              <ControlBar
                playing={isPlaying}
                skipLabel={promptSegment && skipLabel(promptSegment)}
                onPrevious={previous && (() => playEpisode(previous))}
                onNext={next && (() => playEpisode(next))}
                onTogglePlay={() => {
                  poke();
                  togglePlay();
                }}
                onTracks={() => setMode('tracks')}
                onSkip={() => promptSegment && skip(promptSegment)}
              />
            ) : null}
          </LinearGradient>
        </Animated.View>
      ) : null}

      {mode === 'tracks' ? <TrackMenu player={player} titles={stream.trackTitles} onClose={() => setMode('watch')} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
  transparent: { backgroundColor: 'transparent' },
  chrome: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  gradient: { paddingHorizontal: space.gutter, paddingTop: space.xl * 3, paddingBottom: space.lg, gap: space.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  timeline: { marginTop: space.md },
  pill: {
    position: 'absolute',
    right: space.gutter,
    bottom: 130,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.text,
  },
  pillText: { color: colors.bg, fontSize: 13, fontWeight: '700' },
});
