import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { getDeviceId, requireSession } from '../session';
import { api, buildUrl, TICKS_PER_SECOND } from './api';

const MAX_BITRATE = 120_000_000;

const embedded = (formats: string[]) => formats.map((Format) => ({ Format, Method: 'Embed' }));

/**
 * Tuned for Media3 on MediaTek TV SoCs: hardware HEVC/AV1/VP9/Dolby Vision and AC3/EAC3/DTS decoders,
 * so nearly everything direct-plays and the server only remuxes or transcodes as a fallback.
 */
const DEVICE_PROFILE = {
  Name: 'Mako Android TV',
  MaxStreamingBitrate: MAX_BITRATE,
  MaxStaticBitrate: MAX_BITRATE,
  DirectPlayProfiles: [
    {
      Type: 'Video',
      Container: 'mp4,m4v,mkv,webm,mov,ts,m2ts',
      VideoCodec: 'h264,hevc,vp9,av1,mpeg4,mpeg2video',
      AudioCodec: 'aac,mp3,ac3,eac3,dts,flac,opus,vorbis,alac,pcm_s16le,pcm_s24le',
    },
  ],
  TranscodingProfiles: [
    {
      Type: 'Video',
      Container: 'ts',
      Protocol: 'hls',
      Context: 'Streaming',
      VideoCodec: 'hevc,h264',
      AudioCodec: 'eac3,ac3,aac',
      MaxAudioChannels: '6',
      MinSegments: 1,
      BreakOnNonKeyFrames: true,
    },
  ],
  ContainerProfiles: [],
  CodecProfiles: [],
  SubtitleProfiles: [
    ...embedded(['srt', 'subrip', 'ass', 'ssa', 'vtt', 'webvtt', 'pgssub']),
    { Format: 'dvdsub', Method: 'Encode' },
    { Format: 'dvbsub', Method: 'Encode' },
  ],
};

const mediaSource = z.object({
  Id: z.string(),
  SupportsDirectPlay: z.boolean(),
  SupportsDirectStream: z.boolean(),
  TranscodingUrl: z.string().nullish(),
  Container: z.string().nullish(),
  MediaStreams: z
    .array(
      z.object({
        Type: z.string(),
        DisplayTitle: z.string().nullish(),
        Codec: z.string().nullish(),
        IsExternal: z.boolean().nullish(),
      }),
    )
    .nullish(),
});

const playbackInfo = z.object({
  PlaySessionId: z.string().nullish(),
  MediaSources: z.array(mediaSource).min(1),
});

export type PlayMethod = 'DirectPlay' | 'DirectStream' | 'Transcode';

export type Stream = {
  uri: string;
  contentType: 'progressive' | 'hls';
  headers: Record<string, string>;
  itemId: string;
  mediaSourceId: string;
  playSessionId: string | undefined;
  playMethod: PlayMethod;
  /** Server-side names for the embedded tracks, in container order, for labelling the player's tracks. */
  trackTitles: { audio: string[]; subtitle: string[] };
};

/** Titles of embedded streams of one type. External subtitles are not visible to the player. */
function embeddedTitles(streams: z.infer<typeof mediaSource>['MediaStreams'], type: 'Audio' | 'Subtitle') {
  return (streams ?? [])
    .filter(({ Type, IsExternal }) => Type === type && !IsExternal)
    .map(({ DisplayTitle, Codec }) => DisplayTitle ?? Codec ?? '');
}

/** Negotiates a stream with the server, preferring direct play. */
export async function resolveStream(itemId: string, startSeconds: number, signal?: AbortSignal): Promise<Stream> {
  const { server, token, userId } = requireSession();
  const { MediaSources, PlaySessionId } = await api(`Items/${itemId}/PlaybackInfo`, playbackInfo, {
    method: 'POST',
    signal,
    query: { userId },
    body: {
      UserId: userId,
      DeviceProfile: DEVICE_PROFILE,
      MaxStreamingBitrate: MAX_BITRATE,
      StartTimeTicks: Math.round(startSeconds * TICKS_PER_SECOND),
      AutoOpenLiveStream: true,
      EnableDirectPlay: true,
      EnableDirectStream: true,
      EnableTranscoding: true,
      AllowVideoStreamCopy: true,
      AllowAudioStreamCopy: true,
    },
  });
  const [source] = MediaSources;
  const common = {
    headers: { Authorization: `MediaBrowser Token="${token}"` },
    itemId,
    mediaSourceId: source.Id,
    playSessionId: PlaySessionId ?? undefined,
    trackTitles: { audio: embeddedTitles(source.MediaStreams, 'Audio'), subtitle: embeddedTitles(source.MediaStreams, 'Subtitle') },
  };

  if (source.SupportsDirectPlay || (source.SupportsDirectStream && !source.TranscodingUrl)) {
    return {
      ...common,
      contentType: 'progressive',
      playMethod: source.SupportsDirectPlay ? 'DirectPlay' : 'DirectStream',
      uri: buildUrl(server, `Videos/${itemId}/stream`, {
        static: true,
        mediaSourceId: source.Id,
        playSessionId: PlaySessionId ?? undefined,
        deviceId: getDeviceId(),
        ApiKey: token,
      }),
    };
  }

  if (!source.TranscodingUrl) throw new Error('Servern erbjöd ingen spelbar ström');
  return { ...common, contentType: 'hls', playMethod: 'Transcode', uri: buildUrl(server, source.TranscodingUrl) };
}

/** Shared by the player and the detail page, which prefetches it so playback starts sooner. */
export const playbackQueries = {
  stream: (itemId: string, startSeconds: number) =>
    queryOptions({
      queryKey: ['stream', itemId, startSeconds],
      queryFn: ({ signal }) => resolveStream(itemId, startSeconds, signal),
      staleTime: 60_000,
      gcTime: 60_000,
      retry: false,
    }),
};

type Progress = { positionSeconds: number; isPaused: boolean };

function report(path: string, stream: Stream, { positionSeconds, isPaused }: Progress) {
  return api(path, z.unknown(), {
    method: 'POST',
    body: {
      ItemId: stream.itemId,
      MediaSourceId: stream.mediaSourceId,
      PlaySessionId: stream.playSessionId,
      PlayMethod: stream.playMethod,
      PositionTicks: Math.round(positionSeconds * TICKS_PER_SECOND),
      IsPaused: isPaused,
      CanSeek: true,
    },
  }).catch(() => undefined);
}

export const reportStart = (stream: Stream, progress: Progress) => report('Sessions/Playing', stream, progress);
export const reportProgress = (stream: Stream, progress: Progress) => report('Sessions/Playing/Progress', stream, progress);
export const reportStop = (stream: Stream, progress: Progress) => report('Sessions/Playing/Stopped', stream, progress);
