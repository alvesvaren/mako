/**
 * How a stream reaches the TV, worked out from what the server negotiated. Plain functions with no
 * UI or i18n, so they can be tested on their own; the player's info panel puts them into words.
 */
import type { MediaSource, MediaStream, TranscodingInfo } from './jellyfin/playback';

export type PlayMethod = 'DirectPlay' | 'DirectStream' | 'Transcode';

/** Jellyfin's `TranscodeReason` flags (10.11). Servers may send others; those are shown raw. */
export const TRANSCODE_REASONS = [
  'ContainerNotSupported',
  'VideoCodecNotSupported',
  'AudioCodecNotSupported',
  'SubtitleCodecNotSupported',
  'AudioIsExternal',
  'SecondaryAudioNotSupported',
  'VideoProfileNotSupported',
  'VideoLevelNotSupported',
  'VideoResolutionNotSupported',
  'VideoBitDepthNotSupported',
  'VideoFramerateNotSupported',
  'RefFramesNotSupported',
  'AnamorphicVideoNotSupported',
  'InterlacedVideoNotSupported',
  'AudioChannelsNotSupported',
  'AudioProfileNotSupported',
  'AudioSampleRateNotSupported',
  'AudioBitDepthNotSupported',
  'ContainerBitrateExceedsLimit',
  'VideoBitrateNotSupported',
  'AudioBitrateNotSupported',
  'UnknownVideoStreamInfo',
  'UnknownAudioStreamInfo',
  'DirectPlayError',
  'VideoRangeTypeNotSupported',
  'VideoCodecTagNotSupported',
  'StreamCountExceedsLimit',
] as const;

export type TranscodeReason = (typeof TRANSCODE_REASONS)[number];

/** The translation key for a reason, such as `reasonVideoCodecNotSupported`. */
export type ReasonKey = `reason${TranscodeReason}`;

export function reasonKeyOf(reason: string): ReasonKey | undefined {
  return (TRANSCODE_REASONS as readonly string[]).includes(reason) ? (`reason${reason}` as ReasonKey) : undefined;
}

/** `SomeNewHDRReason` → `Some new HDR reason`, for reasons this app does not know yet. */
export function humanizeReason(reason: string) {
  const words = reason
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(' ');
  return words.map((word, index) => (index === 0 || word === word.toUpperCase() ? word : word.toLowerCase())).join(' ');
}

/** A query parameter, decoded and matched case-insensitively (Jellyfin mixes `VideoCodec` and `videoCodec`). */
export function queryParam(url: string | null | undefined, name: string): string | undefined {
  const query = url?.split('?')[1]?.split('#')[0];
  const wanted = name.toLowerCase();
  for (const pair of query?.split('&') ?? []) {
    const [key, value = ''] = pair.split('=');
    if (decodeURIComponent(key).toLowerCase() === wanted) return decodeURIComponent(value.replace(/\+/g, ' '));
  }
  return undefined;
}

const listParam = (url: string | null | undefined, name: string) =>
  queryParam(url, name)
    ?.split(',')
    .map((value) => value.trim())
    .filter(Boolean) ?? [];

/** Stream indices start at 0, so 0 counts; a missing or empty value does not. */
const numberParam = (url: string | null | undefined, name: string) => {
  const raw = queryParam(url, name);
  const value = raw ? Number(raw) : NaN;
  return Number.isFinite(value) && value >= 0 ? value : undefined;
};

/** The `TranscodeReasons` the server put in a transcoding URL. */
export const transcodeReasonsOf = (url: string | null | undefined) => listParam(url, 'TranscodeReasons');

/** Reasons that only concern the container: the streams themselves can be copied into a new one. */
const REMUX_REASONS: readonly string[] = ['ContainerNotSupported'];

export const videoStreamOf = (source: MediaSource) => source.MediaStreams?.find(({ Type }) => Type === 'Video');

export const streamAt = (source: MediaSource, index: number | null | undefined) =>
  index == null ? undefined : source.MediaStreams?.find(({ Index }) => Index === index);

/**
 * How the server delivers a source. A transcoding URL whose only reason is the container, and whose
 * target codecs include the source's, is a remux: the server copies the streams into HLS segments.
 */
export function playMethodOf(source: MediaSource): PlayMethod {
  if (source.SupportsDirectPlay) return 'DirectPlay';
  const url = source.TranscodingUrl;
  if (!url) return 'DirectStream';
  const reasons = transcodeReasonsOf(url);
  const audioIndex = numberParam(url, 'AudioStreamIndex') ?? source.DefaultAudioStreamIndex;
  const copies = (codec: string | null | undefined, param: string) => !codec || listParam(url, param).includes(codec.toLowerCase());
  const remux =
    reasons.length > 0 &&
    reasons.every((reason) => REMUX_REASONS.includes(reason)) &&
    copies(videoStreamOf(source)?.Codec, 'VideoCodec') &&
    copies(streamAt(source, audioIndex)?.Codec, 'AudioCodec');
  return remux ? 'DirectStream' : 'Transcode';
}

/** The live session settles what the URL could only suggest: whether both streams are copied. */
export function liveDeliveryOf(predicted: PlayMethod, live: TranscodingInfo | null | undefined): PlayMethod {
  if (!live || predicted === 'DirectPlay') return predicted;
  return live.IsVideoDirect && live.IsAudioDirect ? 'DirectStream' : 'Transcode';
}

/** What a transcoding URL asks the server for. Codec lists are in order of preference. */
export function transcodeTargetOf(url: string | null | undefined) {
  const subtitleMethod = queryParam(url, 'SubtitleMethod');
  return {
    videoCodecs: listParam(url, 'VideoCodec'),
    audioCodecs: listParam(url, 'AudioCodec'),
    videoBitrate: numberParam(url, 'VideoBitrate'),
    audioBitrate: numberParam(url, 'AudioBitrate'),
    /** The subtitle the server draws into the picture, if any. */
    burnedSubtitle: subtitleMethod?.toLowerCase() === 'encode' ? numberParam(url, 'SubtitleStreamIndex') : undefined,
  };
}

export type SubtitleRendering = 'burnedIn' | 'player' | 'overlay';

/**
 * Who draws a subtitle: the server into the picture, the player from the stream, or the app from a
 * text file (`overlay`).
 */
export function subtitleRenderingOf(stream: MediaStream, burnedSubtitle: number | undefined): SubtitleRendering {
  if (stream.Index === burnedSubtitle || stream.DeliveryMethod === 'Encode') return 'burnedIn';
  if (stream.DeliveryMethod === 'External') return 'overlay';
  return 'player';
}

const CODECS: Record<string, string> = {
  h264: 'H.264',
  hevc: 'HEVC',
  h265: 'HEVC',
  av1: 'AV1',
  vp8: 'VP8',
  vp9: 'VP9',
  mpeg2video: 'MPEG-2',
  mpeg4: 'MPEG-4',
  vc1: 'VC-1',
  aac: 'AAC',
  ac3: 'AC3',
  eac3: 'E-AC3',
  truehd: 'TrueHD',
  dts: 'DTS',
  flac: 'FLAC',
  opus: 'Opus',
  vorbis: 'Vorbis',
  mp3: 'MP3',
  alac: 'ALAC',
  subrip: 'SRT',
  srt: 'SRT',
  ass: 'ASS',
  ssa: 'SSA',
  webvtt: 'WebVTT',
  vtt: 'WebVTT',
  pgssub: 'PGS',
  dvdsub: 'VobSub',
  dvbsub: 'DVB',
  mov_text: 'MOV text',
};

/** `hevc` → `HEVC`, `pgssub` → `PGS`; unknown codecs upper-cased. */
export const codecName = (codec: string) => CODECS[codec.toLowerCase()] ?? (codec.startsWith('pcm') ? 'PCM' : codec.toUpperCase());

const RANGES: Record<string, string> = {
  SDR: 'SDR',
  HDR10: 'HDR10',
  HDR10Plus: 'HDR10+',
  HLG: 'HLG',
  DOVI: 'Dolby Vision',
  DOVIWithHDR10: 'Dolby Vision · HDR10',
  DOVIWithHDR10Plus: 'Dolby Vision · HDR10+',
  DOVIWithHLG: 'Dolby Vision · HLG',
  DOVIWithSDR: 'Dolby Vision · SDR',
  DOVIWithEL: 'Dolby Vision (EL)',
  DOVIWithELHDR10Plus: 'Dolby Vision (EL) · HDR10+',
  DOVIInvalid: 'Dolby Vision',
};

/** Jellyfin's `VideoRangeType` as it is usually written; `Unknown` is dropped. */
export const rangeName = (range: string | null | undefined) => (range && range !== 'Unknown' ? (RANGES[range] ?? range) : undefined);

/** `4K`, `1080p`… by width, so scope and flat crops of the same master get the same name. */
export function resolutionName(width: number | null | undefined, height: number | null | undefined) {
  if (!width || !height) return undefined;
  if (width >= 3800) return '4K';
  if (width >= 2500) return '1440p';
  if (width >= 1900) return '1080p';
  if (width >= 1260) return '720p';
  return `${height}p`;
}

const LAYOUTS: Record<number, string> = { 1: 'mono', 2: 'stereo', 6: '5.1', 8: '7.1' };

/** `stereo`, `5.1`: FFmpeg's layout names without variants like `(side)`, or a guess from the count. */
export function channelLayoutOf(layout: string | null | undefined, channels?: number | null) {
  return layout?.replace(/\(.*\)$/, '') || (channels ? (LAYOUTS[channels] ?? `${channels} ch`) : undefined);
}
