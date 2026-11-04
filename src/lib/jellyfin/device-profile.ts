import type { Capabilities } from '../../../modules/mako-codecs';

export const MAX_BITRATE = 120_000_000;

/** Decoded in software by Media3 or the platform on every Android TV, or plain PCM. */
const ALWAYS_AUDIO = ['aac', 'mp3', 'flac', 'opus', 'vorbis', 'pcm_s16le', 'pcm_s24le'];

const CONTAINERS = 'mp4,m4v,mkv,webm,mov,ts,m2ts';

/**
 * Without the native module: tuned for Media3 on MediaTek TV SoCs, with hardware HEVC/AV1/VP9/Dolby
 * Vision and AC3/EAC3/DTS decoders.
 */
const FALLBACK: Capabilities = {
  video: ['h264', 'hevc', 'vp9', 'av1', 'mpeg4', 'mpeg2video'].map((codec) => ({ codec, maxWidth: 4096, maxHeight: 2304, tenBit: true })),
  audio: ['aac', 'mp3', 'ac3', 'eac3', 'dts', 'flac', 'opus', 'vorbis', 'alac'],
  passthrough: [],
  maxChannels: 6,
  hdr: ['DOVI', 'HDR10', 'HLG', 'HDR10Plus'],
  dolbyVision: true,
};

/**
 * The HDR range types Jellyfin may send untouched. Anything else it tone-maps. Dolby Vision with a
 * fallback layer plays as that layer when there is no Dolby Vision decoder or display.
 */
export function rangeTypes({ hdr, dolbyVision }: Pick<Capabilities, 'hdr' | 'dolbyVision'>): string[] {
  const types = ['SDR', 'DOVIWithSDR'];
  if (hdr.includes('HDR10')) types.push('HDR10', 'DOVIWithHDR10');
  if (hdr.includes('HDR10Plus')) types.push('HDR10Plus', 'DOVIWithHDR10Plus');
  if (hdr.includes('HLG')) types.push('HLG', 'DOVIWithHLG');
  if (dolbyVision && hdr.includes('DOVI')) types.push('DOVI', 'DOVIInvalid');
  return types;
}

const condition = (Condition: string, Property: string, Value: string | number) => ({
  Condition,
  Property,
  Value: String(Value),
  IsRequired: false,
});

const embedded = (formats: string[]) => formats.map((Format) => ({ Format, Method: 'Embed' }));

/** The Jellyfin device profile for what this TV decodes, passes through and displays. */
export function buildDeviceProfile(capabilities: Capabilities | null) {
  const caps = capabilities ?? FALLBACK;
  const video = caps.video.length ? caps.video : FALLBACK.video.filter(({ codec }) => codec === 'h264');
  const videoCodecs = video.map(({ codec }) => codec);
  const audio = [...new Set([...ALWAYS_AUDIO, ...caps.audio, ...caps.passthrough])];
  const ranges = rangeTypes(caps).join('|');
  const surround = audio.includes('eac3') || audio.includes('ac3');

  return {
    Name: 'Mako Android TV',
    MaxStreamingBitrate: MAX_BITRATE,
    MaxStaticBitrate: MAX_BITRATE,
    DirectPlayProfiles: [{ Type: 'Video', Container: CONTAINERS, VideoCodec: videoCodecs.join(','), AudioCodec: audio.join(',') }],
    TranscodingProfiles: [
      {
        Type: 'Video',
        Container: 'ts',
        Protocol: 'hls',
        Context: 'Streaming',
        VideoCodec: videoCodecs.includes('hevc') ? 'hevc,h264' : 'h264',
        AudioCodec: ['eac3', 'ac3', 'aac'].filter((codec) => audio.includes(codec)).join(','),
        MaxAudioChannels: String(surround ? Math.max(6, Math.min(caps.maxChannels, 8)) : 2),
        MinSegments: 1,
        BreakOnNonKeyFrames: true,
      },
    ],
    ContainerProfiles: [],
    CodecProfiles: video.map(({ codec, maxWidth, maxHeight, tenBit }) => ({
      Type: 'Video',
      Codec: codec,
      Conditions: [
        condition('LessThanEqual', 'Width', maxWidth),
        condition('LessThanEqual', 'Height', maxHeight),
        ...(tenBit ? [] : [condition('LessThanEqual', 'VideoBitDepth', 8)]),
        ...(['hevc', 'av1', 'vp9'].includes(codec) ? [condition('EqualsAny', 'VideoRangeType', ranges)] : []),
      ],
    })),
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
