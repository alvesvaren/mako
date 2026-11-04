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
  // Text subtitles outside the container arrive as files the app renders itself (other text formats
  // are converted to SRT by the server); without that the server would burn them in and transcode.
  SubtitleProfiles: [
    ...embedded(['srt', 'subrip', 'ass', 'ssa', 'vtt', 'webvtt', 'pgssub']),
    ...['srt', 'subrip', 'vtt', 'webvtt'].map((Format) => ({ Format, Method: 'External' })),
    { Format: 'dvdsub', Method: 'Encode' },
    { Format: 'dvbsub', Method: 'Encode' },
  ],
};

const mediaStream = z.object({
  Type: z.string(),
  Index: z.number(),
  Title: z.string().nullish(),
  DisplayTitle: z.string().nullish(),
  Language: z.string().nullish(),
  Codec: z.string().nullish(),
  ChannelLayout: z.string().nullish(),
  IsExternal: z.boolean().nullish(),
  IsForced: z.boolean().nullish(),
  DeliveryMethod: z.string().nullish(),
  DeliveryUrl: z.string().nullish(),
});

const mediaSource = z.object({
  Id: z.string(),
  SupportsDirectPlay: z.boolean(),
  SupportsDirectStream: z.boolean(),
  TranscodingUrl: z.string().nullish(),
  Container: z.string().nullish(),
  MediaStreams: z.array(mediaStream).nullish(),
  DefaultAudioStreamIndex: z.number().nullish(),
  DefaultSubtitleStreamIndex: z.number().nullish(),
});

const playbackInfo = z.object({
  PlaySessionId: z.string().nullish(),
  MediaSources: z.array(mediaSource).min(1),
});

export type PlayMethod = 'DirectPlay' | 'DirectStream' | 'Transcode';

/** An audio or subtitle stream as the server lists it. */
export type Track = {
  /** The server's stream index. */
  index: number;
  label: string;
  /** The stream's own title, such as "Signs & Songs", without the server's additions. */
  title: string | undefined;
  language: string | undefined;
  codec: string | undefined;
  /** Audio only: `stereo`, `5.1` and so on. */
  channels: string | undefined;
  forced: boolean;
  /** A subtitle the player cannot show itself: a text file the app draws over the video. */
  url: string | undefined;
};

export type Stream = {
  uri: string;
  contentType: 'progressive' | 'hls';
  headers: Record<string, string>;
  itemId: string;
  mediaSourceId: string;
  playSessionId: string | undefined;
  playMethod: PlayMethod;
  /** In container order, so tracks the player shows itself line up with its own track lists. */
  tracks: { audio: Track[]; subtitles: Track[]; defaultAudio: number | null; defaultSubtitle: number | null };
};

type MediaStream = z.infer<typeof mediaStream>;

/**
 * Whether a subtitle can be shown or hidden mid-playback: the player has it in the stream, or it
 * arrives as a file. Ones the server burns in would need a new session.
 */
const switchable = ({ DeliveryMethod, DeliveryUrl, IsExternal }: MediaStream) =>
  DeliveryMethod === 'External' ? Boolean(DeliveryUrl) : DeliveryMethod === 'Embed' || (!DeliveryMethod && !IsExternal);

function tracksOf(streams: MediaStream[], type: 'Audio' | 'Subtitle', server: string): Track[] {
  return streams
    .filter((stream) => stream.Type === type && (type === 'Audio' || switchable(stream)))
    .map(({ Index, Title, DisplayTitle, Language, Codec, ChannelLayout, IsForced, DeliveryMethod, DeliveryUrl }) => ({
      index: Index,
      label: DisplayTitle ?? Title ?? Codec ?? '',
      title: Title ?? undefined,
      language: Language ?? undefined,
      codec: Codec ?? undefined,
      channels: ChannelLayout ?? undefined,
      forced: Boolean(IsForced),
      url: DeliveryMethod === 'External' && DeliveryUrl ? buildUrl(server, DeliveryUrl) : undefined,
    }));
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
    tracks: {
      audio: tracksOf(source.MediaStreams ?? [], 'Audio', server),
      subtitles: tracksOf(source.MediaStreams ?? [], 'Subtitle', server),
      defaultAudio: source.DefaultAudioStreamIndex ?? null,
      defaultSubtitle: source.DefaultSubtitleStreamIndex ?? null,
    },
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
