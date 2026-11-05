import type { Capabilities, VideoDecoder } from '../../../modules/mako-codecs';

/** Highest bitrate the app ever asks for; the bitrate setting can lower it. */
export const MAX_BITRATE = 120_000_000;

/** PCM in the container; Media3 plays it without a decoder. */
const PCM = ['pcm_s16le', 'pcm_s24le'];

const CONTAINERS = 'mp4,m4v,mkv,webm,mov,ts,m2ts';

/** Codecs whose streams carry HDR, so the server checks their range type. */
const HDR_CODECS = ['hevc', 'av1', 'vp9'];

/** Above this width the stricter 2160p frame-rate limit applies. */
const UHD_WIDTH = 2560;

/**
 * Without the native module: tuned for Media3 on MediaTek TV SoCs, with hardware HEVC/AV1/VP9/Dolby
 * Vision and AC3/EAC3/DTS decoders. No level or frame-rate limits, as before the module existed.
 */
const FALLBACK: Capabilities = {
  video: ['h264', 'hevc', 'vp9', 'av1', 'mpeg4', 'mpeg2video'].map((codec) => ({
    codec,
    decoder: '',
    hardware: true,
    maxWidth: 4096,
    maxHeight: 2304,
    tenBit: true,
    maxLevel: 0,
    fps1080: 0,
    fps2160: 0,
  })),
  dolbyVision: [5, 7, 8],
  hdr: ['DOVI', 'HDR10', 'HLG', 'HDR10Plus'],
  audio: ['aac', 'mp3', 'ac3', 'eac3', 'dts', 'flac', 'opus', 'vorbis', 'alac'],
  passthrough: [],
  maxChannels: 6,
};

/**
 * The HDR range types Jellyfin may send untouched; anything else it tone-maps or strips. Media3 plays
 * Dolby Vision profile 8 and 10 through a plain HEVC/AV1 decoder when there's no Dolby Vision one, so
 * those only need the fallback layer's format. Profile 5 has no fallback layer, and profile 7 (the
 * enhancement layer in the same track) has no plain-decoder path in Media3, so both need a Dolby
 * Vision decoder that takes them. HDR10+ shows as HDR10 on a display without dynamic metadata.
 */
export function rangeTypes({ hdr, dolbyVision }: Pick<Capabilities, 'hdr' | 'dolbyVision'>): string[] {
  const dvDisplay = hdr.includes('DOVI');
  const hdr10 = hdr.includes('HDR10');
  const types = ['SDR', 'DOVIWithSDR'];
  if (hdr10) types.push('HDR10', 'DOVIWithHDR10', 'HDR10Plus', 'DOVIWithHDR10Plus');
  if (hdr.includes('HLG')) types.push('HLG', 'DOVIWithHLG');
  if (dvDisplay && dolbyVision.includes(5)) types.push('DOVI');
  if (dolbyVision.includes(7) && (dvDisplay || hdr10)) types.push('DOVIWithEL', 'DOVIWithELHDR10Plus');
  if (dvDisplay && dolbyVision.length) types.push('DOVIInvalid');
  return types;
}

const condition = (Condition: string, Property: string, Value: string | number) => ({
  Condition,
  Property,
  Value: String(Value),
  IsRequired: false,
});

type Condition = ReturnType<typeof condition>;

const embedded = (formats: string[]) => formats.map((Format) => ({ Format, Method: 'Embed' }));

/** Limits for one decoder: size, bit depth, level, frame rate and, for HDR codecs, range type. */
function codecProfiles({ codec, maxWidth, maxHeight, tenBit, maxLevel, fps1080, fps2160 }: VideoDecoder, ranges: string) {
  const conditions: Condition[] = [condition('LessThanEqual', 'Width', maxWidth), condition('LessThanEqual', 'Height', maxHeight)];
  if (!tenBit) conditions.push(condition('LessThanEqual', 'VideoBitDepth', 8));
  if (maxLevel) conditions.push(condition('LessThanEqual', 'VideoLevel', maxLevel));
  if (fps1080) conditions.push(condition('LessThanEqual', 'VideoFramerate', fps1080));
  if (HDR_CODECS.includes(codec)) conditions.push(condition('EqualsAny', 'VideoRangeType', ranges));

  const profiles: { Type: string; Codec: string; ApplyConditions?: Condition[]; Conditions: Condition[] }[] = [
    { Type: 'Video', Codec: codec, Conditions: conditions },
  ];
  // A decoder that does 1080p60 but only 2160p30 gets the lower limit for large video.
  if (fps2160 && fps2160 < fps1080) {
    profiles.push({
      Type: 'Video',
      Codec: codec,
      ApplyConditions: [condition('GreaterThanEqual', 'Width', UHD_WIDTH)],
      Conditions: [condition('LessThanEqual', 'VideoFramerate', fps2160)],
    });
  }
  return profiles;
}

/** The Jellyfin device profile for what this TV decodes, passes through and displays. */
export function buildDeviceProfile(capabilities: Capabilities | null, maxBitrate = MAX_BITRATE) {
  const caps = capabilities ?? FALLBACK;
  const video = caps.video.length ? caps.video : FALLBACK.video.filter(({ codec }) => codec === 'h264');
  const videoCodecs = video.map(({ codec }) => codec);
  const audio = [...new Set([...caps.audio, ...caps.passthrough, ...PCM])];
  const ranges = rangeTypes(caps).join('|');
  const surround = audio.includes('eac3') || audio.includes('ac3');

  return {
    Name: 'Mako Android TV',
    MaxStreamingBitrate: maxBitrate,
    MaxStaticBitrate: maxBitrate,
    DirectPlayProfiles: [{ Type: 'Video', Container: CONTAINERS, VideoCodec: videoCodecs.join(','), AudioCodec: audio.join(',') }],
    TranscodingProfiles: [
      {
        Type: 'Video',
        Container: 'ts',
        Protocol: 'hls',
        Context: 'Streaming',
        VideoCodec: videoCodecs.includes('hevc') ? 'hevc,h264' : 'h264',
        AudioCodec: ['eac3', 'ac3'].filter((codec) => audio.includes(codec)).concat('aac').join(','),
        MaxAudioChannels: String(surround ? Math.max(6, Math.min(caps.maxChannels, 8)) : 2),
        MinSegments: 1,
        BreakOnNonKeyFrames: true,
      },
    ],
    ContainerProfiles: [],
    CodecProfiles: video.flatMap((decoder) => codecProfiles(decoder, ranges)),
    // Text subtitles outside the container arrive as files the app renders itself (other text formats
    // are converted to SRT by the server); without that the server would burn them in and transcode.
    SubtitleProfiles: [
      ...embedded(['srt', 'subrip', 'ass', 'ssa', 'vtt', 'webvtt', 'pgssub']),
      ...['srt', 'subrip', 'vtt', 'webvtt'].map((Format) => ({ Format, Method: 'External' })),
      { Format: 'dvdsub', Method: 'Encode' },
      { Format: 'dvbsub', Method: 'Encode' },
    ],
  };
}
