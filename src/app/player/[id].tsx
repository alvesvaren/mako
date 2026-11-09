import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useEvent, useEventListener } from 'expo';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { VideoView } from 'expo-video';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, BackHandler, StyleSheet, Text, TVFocusGuideView, useTVEventHandler, View } from 'react-native';

import { Button } from '@/components/button';
import { ControlBar } from '@/components/player/control-bar';
import { PlaybackFailure, StreamFailure } from '@/components/player/failure';
import { usePlaybackReporting, usePlayer, useScrub, useTracks } from '@/components/player/hooks';
import { PlaybackInfo } from '@/components/player/playback-info';
import { SpeedMenu } from '@/components/player/speed-menu';
import { SubtitleOverlay } from '@/components/player/subtitle-overlay';
import { Timeline, type TimelineRef } from '@/components/player/timeline';
import { TrackMenu } from '@/components/player/track-menu';
import { useFade } from '@/hooks/motion';
import { t } from '@/i18n';
import { episodeLabel, resumeSeconds, TICKS_PER_SECOND, type BaseItem } from '@/lib/jellyfin/api';
import { libraryQueries, type Segment, type SegmentType } from '@/lib/jellyfin/library';
import { playbackQueries, sessionQueries, type Stream } from '@/lib/jellyfin/playback';
import { trickplayOf } from '@/lib/jellyfin/trickplay';
import { onRemoteCommand } from '@/lib/jellyfin/remote';
import { liveDeliveryOf } from '@/lib/playback-info';
import { seekTo, setPlaybackRate } from '@/lib/player';
import { streamyfinQueries } from '@/lib/streamyfin';
import { colors, space, type } from '@/theme';

const SEEK_BACK_S = 10;
const SEEK_FORWARD_S = 30;
const OVERLAY_MS = 4000;
/** Hide the skip prompt in a segment's last moments, when skipping would barely help. */
const SEGMENT_TAIL_S = 1;
/** Seek thumbnails download once playback has had the network to itself for a while. */
const TRICKPLAY_PREFETCH_MS = 5000;
/**
 * react-native-tvos forwards only key-up presses on Android TV unless key-down events are enabled.
 * The exception is holding an arrow: one `longLeft`/`longRight` key-down once the hold is
 * recognised, then the same event as key-up on release.
 */
const KEY_DOWN = '0';

const SEEK_KEYS: Record<string, number> = {
  left: -SEEK_BACK_S,
  rewind: -SEEK_BACK_S,
  right: SEEK_FORWARD_S,
  fastForward: SEEK_FORWARD_S,
};

const HOLD_KEYS: Record<string, 1 | -1> = { longLeft: -1, longRight: 1 };

const SKIP_LABELS: Record<SegmentType, string> = {
  Intro: t.player.skipIntro,
  Recap: t.player.skipRecap,
  Preview: t.player.skipPreview,
  Commercial: t.player.skipCommercial,
  Outro: t.player.skipOutro,
  Unknown: t.player.skip,
};

/** Which part of the overlay holds focus; it decides what the remote's keys do. */
type FocusArea = 'timeline' | 'controls' | 'skip';

/** The side panel that is open, if any. */
type Panel = 'tracks' | 'speed' | 'info';

export default function PlayerScreen() {
  const { id, start } = useLocalSearchParams<{ id: string; start?: string }>();
  const startSeconds = Number(start ?? 0);
  const { data: item } = useQuery(libraryQueries.item(id));
  // The session the player opened with is kept: a refetch would hand over a new session and
  // remount the player mid-playback.
  const stream = useQuery({ ...playbackQueries.stream(id, startSeconds), staleTime: Infinity });

  // Paused means offline: React Query holds the request until the network is back.
  if (stream.error || (!stream.data && stream.isPaused)) return <StreamFailure error={stream.error} onRetry={() => stream.refetch()} />;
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

function playEpisode(episode: BaseItem) {
  router.replace({ pathname: '/player/[id]', params: { id: episode.Id, start: String(resumeSeconds(episode)) } });
}

function Player({ stream, startSeconds, item }: { stream: Stream; startSeconds: number; item: BaseItem | undefined }) {
  const { player, failure, retry, onFirstFrame } = usePlayer(stream, startSeconds);
  usePlaybackReporting(player, stream, startSeconds);
  // Never fetched here: the info panel asks the server, and the badge corrects itself from that.
  const { data: live } = useQuery({ ...sessionQueries.transcoding(stream), enabled: false });
  const delivery = liveDeliveryOf(stream.delivery, live);
  // Unknown until the item loads; null for anything but an episode.
  const tracks = useTracks(player, stream, item ? (item.SeriesId ?? null) : undefined);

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
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  // Every player starts at 1×, so the speed resets with the next episode.
  const { playbackRate } = useEvent(player, 'playbackRateChange', { playbackRate: 1 });
  const { duration: loadedDuration } = useEvent(player, 'sourceLoad', {
    videoSource: null,
    duration: player.duration,
    availableVideoTracks: [],
    availableSubtitleTracks: [],
    availableAudioTracks: [],
  });
  // The library knows the length seconds before the stream has opened.
  const duration = loadedDuration || (item?.RunTimeTicks ?? 0) / TICKS_PER_SECOND;
  const scrub = useScrub(player, duration);
  // Memoised so the prefetch below runs once per item, not on every render.
  const trickplay = useMemo(() => trickplayOf(item, stream.mediaSourceId), [item, stream.mediaSourceId]);
  useEffect(() => {
    if (!trickplay) return;
    const timer = setTimeout(() => Image.prefetch(trickplay.sheets, 'disk'), TRICKPLAY_PREFETCH_MS);
    return () => clearTimeout(timer);
  }, [trickplay]);
  const scrubbing = scrub.target != null;
  const position = scrub.target ?? currentTime;

  const inSegment = (segment: Segment, at: number) => at >= segment.start && at < segment.end - SEGMENT_TAIL_S;
  // Based on real playback time, so the prompt never appears (and grabs focus) mid-scrub.
  const promptSegment = scrubbing ? undefined : segments.find((segment) => skipMode(segment) === 'ask' && inSegment(segment, currentTime));

  const skip = (segment: Segment) => {
    if (segment.type === 'Outro' && next) return playEpisode(next);
    seekTo(player, segment.end);
  };
  const skipLabel = (segment: Segment) => (segment.type === 'Outro' && next ? t.player.nextEpisode : SKIP_LABELS[segment.type]);

  const autoSkipped = useRef(new Set<string>());
  useEventListener(player, 'timeUpdate', ({ currentTime: at }) => {
    const segment = segments.find((s) => skipMode(s) === 'auto' && !autoSkipped.current.has(s.id) && inSegment(s, at));
    if (!segment) return;
    autoSkipped.current.add(segment.id);
    skip(segment);
  });
  useEventListener(player, 'playToEnd', () => (next ? playEpisode(next) : router.back()));

  const [visible, setVisible] = useState(true);
  const [panel, setPanel] = useState<Panel | null>(null);
  const focusArea = useRef<FocusArea>('timeline');
  const timelineRef = useRef<TimelineRef>(null);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const focusTimeline = () => timelineRef.current?.requestTVFocus?.();

  /** Hides the overlay; focus leaves the buttons so the next keypress acts on the timeline again. */
  const hide = () => {
    setVisible(false);
    if (focusArea.current === 'controls') focusTimeline();
  };

  /** Shows the overlay and restarts the countdown that hides it. */
  const poke = () => {
    setVisible(true);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(hide, OVERLAY_MS);
  };

  useEffect(() => {
    idleTimer.current = setTimeout(() => setVisible(false), OVERLAY_MS);
    return () => clearTimeout(idleTimer.current);
  }, []);

  const promptId = promptSegment?.id;
  useEffect(() => {
    if (!promptId && focusArea.current === 'skip') focusTimeline();
  }, [promptId]);

  const togglePlay = () => (player.playing ? player.pause() : player.play());

  const openPanel = (which: Panel) => {
    clearTimeout(idleTimer.current);
    setPanel(which);
  };
  const closePanel = () => {
    setPanel(null);
    focusTimeline();
    poke();
  };
  const retryPlayback = () => {
    setPanel(null);
    retry();
    poke();
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (failure) return false;
      if (panel) {
        closePanel();
        return true;
      }
      if (!visible || !isPlaying) return false;
      clearTimeout(idleTimer.current);
      hide();
      return true;
    });
    return () => sub.remove();
  });

  useTVEventHandler((event) => {
    const keyDown = String(event.eventKeyAction) === KEY_DOWN;
    const hold = HOLD_KEYS[event.eventType];
    // Released wherever focus went, so a sweep never keeps running.
    if (hold && !keyDown) scrub.endHold();
    if (panel || failure) return;
    if (hold) {
      poke();
      if (keyDown && focusArea.current === 'timeline') scrub.startHold(hold);
      return;
    }
    if (keyDown) return;
    poke();
    if (event.eventType === 'playPause') return togglePlay();
    const seek = SEEK_KEYS[event.eventType];
    if (seek && focusArea.current === 'timeline') scrub.by(seek);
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

  // The overlay stays mounted while hidden so focus (and with it the keys' meaning) survives.
  const chrome = useFade(!panel && (visible || !isPlaying || scrubbing));

  const title = item?.Type === 'Episode' ? `${item.SeriesName} · ${episodeLabel(item) ?? ''}` : item?.Name;
  const subtitle = item?.Type === 'Episode' ? item.Name : item?.ProductionYear?.toString();

  return (
    <View style={styles.screen}>
      <VideoView player={player} nativeControls={false} contentFit="contain" style={StyleSheet.absoluteFill} onFirstFrameRender={onFirstFrame} />

      {tracks.overlay ? <SubtitleOverlay player={player} url={tracks.overlay} raised={chrome.mounted} /> : null}

      {status === 'loading' ? (
        <View style={[StyleSheet.absoluteFill, styles.center, styles.transparent]}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : null}
      {/*
        Android only routes remote keys into React while a view inside it holds focus, and moves
        focus on key-down before the key-up reaches JS, so focus is trapped inside the overlay.
        A failure replaces it, so the remote cannot wander into hidden controls.
      */}
      {failure ? (
        <PlaybackFailure error={failure} onRetry={retryPlayback} />
      ) : (
        <TVFocusGuideView style={styles.overlay} pointerEvents="box-none" trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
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
                <Timeline
                  ref={timelineRef}
                  position={position}
                  duration={duration}
                  segments={segments}
                  scrubbing={scrubbing}
                  trickplay={trickplay}
                  hasTVPreferredFocus
                  onFocus={() => (focusArea.current = 'timeline')}
                  onPress={togglePlay}
                />
              </View>
              <ControlBar
                playing={isPlaying}
                onPrevious={previous && (() => playEpisode(previous))}
                onNext={next && (() => playEpisode(next))}
                onTogglePlay={togglePlay}
                delivery={delivery}
                rate={playbackRate}
                onTracks={() => openPanel('tracks')}
                onSpeed={() => openPanel('speed')}
                onInfo={() => openPanel('info')}
                onFocus={() => (focusArea.current = 'controls')}
              />
            </LinearGradient>
          </Animated.View>
  
          {promptSegment && !panel ? (
            <View style={styles.skip}>
              <Button
                icon="play-forward"
                label={skipLabel(promptSegment)}
                hasTVPreferredFocus
                onFocus={() => (focusArea.current = 'skip')}
                onPress={() => skip(promptSegment)}
              />
            </View>
          ) : null}
        </TVFocusGuideView>
      )}

      {panel === 'tracks' && !failure ? <TrackMenu tracks={tracks} onClose={closePanel} /> : null}
      {panel === 'speed' && !failure ? <SpeedMenu rate={playbackRate} onPick={(rate) => setPlaybackRate(player, rate)} onClose={closePanel} /> : null}
      {panel === 'info' && !failure ? <PlaybackInfo stream={stream} selection={tracks.selection} onClose={closePanel} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
  transparent: { backgroundColor: 'transparent' },
  overlay: StyleSheet.absoluteFill,
  chrome: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  gradient: { paddingHorizontal: space.gutter, paddingTop: space.xl * 3, paddingBottom: space.lg, gap: space.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  timeline: { marginTop: space.sm },
  skip: { position: 'absolute', right: space.gutter, bottom: 150 },
});
