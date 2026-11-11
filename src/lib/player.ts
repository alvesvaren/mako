import { createVideoPlayer, type BufferOptions, type VideoPlayer } from 'expo-video';

import type { Stream } from './jellyfin/playback';

/** Start as soon as a sliver is buffered; the first bytes over the network are the slow part. */
const PLAYING_BUFFER: BufferOptions = { minBufferForPlayback: 0.5, preferredForwardBufferDuration: 30 };
/** A preloaded player only needs enough to start instantly, sparing the TV's memory and network. */
const WARM_BUFFER: BufferOptions = { minBufferForPlayback: 0.5, preferredForwardBufferDuration: 4 };

/**
 * Seeks may land on the nearest keyframe within this window instead of decoding up to the exact
 * frame, which with long-GOP HEVC on the TV takes seconds. Applies to direct play; HLS segments
 * already start on keyframes.
 */
const SEEK_TOLERANCE = { toleranceBefore: 3, toleranceAfter: 3 };

const keyOf = (stream: Stream) => stream.playSessionId ?? stream.uri;

let warm: { key: string; player: VideoPlayer } | null = null;

const ASS_CODECS = new Set(['ass', 'ssa']);

/**
 * What the player opens. A stream with ASS subtitles in the container is drawn through libass from the start,
 * since the player cannot change that once playing.
 */
export const sourceOf = ({ uri, headers, contentType, tracks }: Stream) => ({
  uri,
  headers,
  contentType,
  assSubtitles: tracks.subtitles.some(({ url, codec }) => !url && ASS_CODECS.has(codec ?? '')),
});

function create(stream: Stream, startSeconds: number, buffer: BufferOptions) {
  const player = createVideoPlayer(sourceOf(stream));
  player.timeUpdateEventInterval = 0.5;
  player.bufferOptions = buffer;
  player.seekTolerance = SEEK_TOLERANCE;
  // Off by default on Android, although expo-video documents it as on.
  player.preservesPitch = true;
  player.currentTime = startSeconds;
  return player;
}

/**
 * Opens and buffers a stream before the user presses play, so the player screen only has to
 * start it. One player at a time: warming another stream releases the previous one.
 */
export function warmUp(stream: Stream, startSeconds: number) {
  if (warm?.key === keyOf(stream)) return;
  discardWarm();
  warm = { key: keyOf(stream), player: create(stream, startSeconds, WARM_BUFFER) };
}

/** Releases the preloaded player, or only the one for `stream` when given. */
export function discardWarm(stream?: Stream) {
  if (!warm || (stream && warm.key !== keyOf(stream))) return;
  warm.player.release();
  warm = null;
}

/*
 * Commands to the player. expo-video takes them as property writes, which the React Compiler
 * rejects inside components and hooks, where it treats the player like any other prop.
 */
export function seekTo(player: VideoPlayer, seconds: number) {
  player.currentTime = seconds;
}

export function setPlaybackRate(player: VideoPlayer, rate: number) {
  player.playbackRate = rate;
}

/** Hands over the preloaded player for `stream`, or creates one. The caller releases it. */
export function takePlayer(stream: Stream, startSeconds: number) {
  if (warm?.key !== keyOf(stream)) return create(stream, startSeconds, PLAYING_BUFFER);
  const { player } = warm;
  warm = null;
  player.bufferOptions = PLAYING_BUFFER;
  return player;
}
