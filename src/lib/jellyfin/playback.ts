import { queryOptions } from '@tanstack/react-query';
import { z } from 'zod';

import { t } from '@/i18n';

import { playMethodOf, type PlayMethod } from '../playback-info';
import { getDeviceId, requireSession } from '../session';
import { api, buildUrl, TICKS_PER_SECOND } from './api';

export type { PlayMethod } from '../playback-info';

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
  Profile: z.string().nullish(),
  ChannelLayout: z.string().nullish(),
  Channels: z.number().nullish(),
  /** Bits per second. */
  BitRate: z.number().nullish(),
  BitDepth: z.number().nullish(),
  Width: z.number().nullish(),
  Height: z.number().nullish(),
  AverageFrameRate: z.number().nullish(),
  /** `SDR`, `HDR10`, `HDR10Plus`, `HLG`, `DOVI`, `DOVIWithHDR10` and so on. */
  VideoRangeType: z.string().nullish(),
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
  /** Bytes. */
  Size: z.number().nullish(),
  /** Bits per second, all streams together. */
  Bitrate: z.number().nullish(),
  MediaStreams: z.array(mediaStream).nullish(),
  DefaultAudioStreamIndex: z.number().nullish(),
  DefaultSubtitleStreamIndex: z.number().nullish(),
});

const playbackInfo = z.object({
  PlaySessionId: z.string().nullish(),
  MediaSources: z.array(mediaSource).min(1),
});

export type MediaSource = z.infer<typeof mediaSource>;
export type MediaStream = z.infer<typeof mediaStream>;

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
  /**
   * What the session reports to the server. Anything over the transcoding URL counts as a
   * transcode there, remuxes included, as in Jellyfin's own clients.
   */
  playMethod: PlayMethod;
  /** How the stream reaches the TV as shown to the user, telling a remux apart from a transcode. */
  delivery: PlayMethod;
  /** The negotiated source, for the playback info panel. */
  source: MediaSource;
  /** In container order, so tracks the player shows itself line up with its own track lists. */
  tracks: { audio: Track[]; subtitles: Track[]; defaultAudio: number | null; defaultSubtitle: number | null };
};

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
    source,
    tracks: {
      audio: tracksOf(source.MediaStreams ?? [], 'Audio', server),
      subtitles: tracksOf(source.MediaStreams ?? [], 'Subtitle', server),
      defaultAudio: source.DefaultAudioStreamIndex ?? null,
      defaultSubtitle: source.DefaultSubtitleStreamIndex ?? null,
    },
  };

  if (source.SupportsDirectPlay || (source.SupportsDirectStream && !source.TranscodingUrl)) {
    const playMethod = source.SupportsDirectPlay ? 'DirectPlay' : 'DirectStream';
    return {
      ...common,
      contentType: 'progressive',
      playMethod,
      delivery: playMethod,
      uri: buildUrl(server, `Videos/${itemId}/stream`, {
        static: true,
        mediaSourceId: source.Id,
        playSessionId: PlaySessionId ?? undefined,
        deviceId: getDeviceId(),
        ApiKey: token,
      }),
    };
  }

  if (!source.TranscodingUrl) throw new Error(t.player.noPlayableStream);
  return {
    ...common,
    contentType: 'hls',
    playMethod: 'Transcode',
    delivery: playMethodOf(source),
    uri: buildUrl(server, source.TranscodingUrl),
  };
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

/** Accepts the reason flags as a list (current servers) or a comma-separated string. */
const reasonList = z
  .union([z.array(z.string()), z.string().transform((value) => value.split(',').filter(Boolean))])
  .nullish()
  .catch(undefined);

/** What the server's encoder is doing for a session right now. */
const transcodingInfo = z.object({
  Container: z.string().nullish(),
  VideoCodec: z.string().nullish(),
  AudioCodec: z.string().nullish(),
  IsVideoDirect: z.boolean().nullish(),
  IsAudioDirect: z.boolean().nullish(),
  /** Bits per second. */
  Bitrate: z.number().nullish(),
  Width: z.number().nullish(),
  Height: z.number().nullish(),
  AudioChannels: z.number().nullish(),
  HardwareAccelerationType: z.string().nullish(),
  TranscodeReasons: reasonList,
});

export type TranscodingInfo = z.infer<typeof transcodingInfo>;

const sessionInfo = z.object({
  PlayState: z.object({ MediaSourceId: z.string().nullish() }).nullish(),
  // An unexpected shape only costs the live details, not the whole list.
  TranscodingInfo: transcodingInfo.nullish().catch(null),
});

export const sessionQueries = {
  /**
   * What the server's encoder is doing for this device's session, or null when it is not encoding
   * (yet) or does not show this user its sessions. Only meaningful for streams over the transcoding URL.
   */
  transcoding: (stream: Stream) =>
    queryOptions({
      queryKey: ['playbackSession', stream.playSessionId ?? stream.uri],
      queryFn: async ({ signal }) => {
        const sessions = await api('Sessions', z.array(sessionInfo), { signal, query: { deviceId: getDeviceId() } });
        const own = sessions.find(({ PlayState }) => PlayState?.MediaSourceId === stream.mediaSourceId) ?? sessions[0];
        return own?.TranscodingInfo ?? null;
      },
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
