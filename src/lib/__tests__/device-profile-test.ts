import { describe, expect, it } from 'vitest';
import type { Capabilities, VideoDecoder } from '../../../modules/mako-codecs';
import { autoBitrate } from '@/lib/bitrate';
import { decoderLine, levelName } from '@/lib/capabilities-text';
import { buildDeviceProfile, rangeTypes } from '@/lib/jellyfin/device-profile';

const decoder = (codec: string, overrides: Partial<VideoDecoder> = {}): VideoDecoder => ({
  codec,
  decoder: `c2.vendor.${codec}.decoder`,
  hardware: true,
  maxWidth: 3840,
  maxHeight: 2160,
  tenBit: true,
  maxLevel: 0,
  fps1080: 120,
  fps2160: 60,
  ...overrides,
});

const caps: Capabilities = {
  video: [
    decoder('h264', { maxWidth: 1920, maxHeight: 1080, tenBit: false, maxLevel: 42, fps2160: 0 }),
    decoder('hevc', { maxLevel: 153, fps1080: 60, fps2160: 30 }),
  ],
  dolbyVision: [],
  hdr: ['HDR10'],
  audio: ['aac', 'mp3', 'ac3'],
  passthrough: ['eac3', 'truehd'],
  maxChannels: 8,
};

const conditionsOf = (profile: { Conditions: { Property: string; Value: string }[] }) =>
  Object.fromEntries(profile.Conditions.map(({ Property, Value }) => [Property, Value]));

describe('buildDeviceProfile', () => {
  it('direct-plays only the decoders the device has, plus passthrough audio and PCM', () => {
    const [direct] = buildDeviceProfile(caps).DirectPlayProfiles;
    expect(direct.VideoCodec).toBe('h264,hevc');
    expect(direct.AudioCodec.split(',').sort()).toEqual(['aac', 'ac3', 'eac3', 'mp3', 'pcm_s16le', 'pcm_s24le', 'truehd']);
  });

  it('limits size, bit depth, level, frame rate and HDR per codec', () => {
    const [h264, hevc] = buildDeviceProfile(caps).CodecProfiles;
    expect(conditionsOf(h264)).toEqual({ Width: '1920', Height: '1080', VideoBitDepth: '8', VideoLevel: '42', VideoFramerate: '120' });
    expect(conditionsOf(hevc)).toMatchObject({ VideoLevel: '153', VideoFramerate: '60', VideoRangeType: rangeTypes(caps).join('|') });
    expect(hevc.Conditions.map(({ Property }) => Property)).not.toContain('VideoBitDepth');
  });

  it('applies the lower 2160p frame rate to large video only', () => {
    const uhd = buildDeviceProfile(caps).CodecProfiles.filter((profile) => 'ApplyConditions' in profile);
    expect(uhd).toEqual([
      expect.objectContaining({
        Codec: 'hevc',
        ApplyConditions: [expect.objectContaining({ Condition: 'GreaterThanEqual', Property: 'Width', Value: '2560' })],
        Conditions: [expect.objectContaining({ Property: 'VideoFramerate', Value: '30' })],
      }),
    ]);
  });

  it('transcodes to codecs the device has, always with AAC to fall back on', () => {
    const [transcode] = buildDeviceProfile({ ...caps, video: [caps.video[0]], audio: ['mp3'], passthrough: [] }).TranscodingProfiles;
    expect(transcode.VideoCodec).toBe('h264');
    expect(transcode.AudioCodec).toBe('aac');
    expect(transcode.MaxAudioChannels).toBe('2');
  });

  it('carries the bitrate limit', () => {
    const profile = buildDeviceProfile(caps, 20_000_000);
    expect(profile.MaxStreamingBitrate).toBe(20_000_000);
    expect(profile.MaxStaticBitrate).toBe(20_000_000);
  });

  it('falls back to the earlier MediaTek profile without the native module', () => {
    const profile = buildDeviceProfile(null);
    const [direct] = profile.DirectPlayProfiles;
    expect(direct.VideoCodec.split(',').sort()).toEqual(['av1', 'h264', 'hevc', 'mpeg2video', 'mpeg4', 'vp9']);
    expect(direct.AudioCodec.split(',').sort()).toEqual(
      ['aac', 'mp3', 'ac3', 'eac3', 'dts', 'flac', 'opus', 'vorbis', 'alac', 'pcm_s16le', 'pcm_s24le'].sort(),
    );
    const properties = profile.CodecProfiles.flatMap(({ Conditions }) => Conditions.map(({ Property }) => Property));
    expect(properties).not.toContain('VideoLevel');
    expect(properties).not.toContain('VideoFramerate');
    const hevc = profile.CodecProfiles.find(({ Codec }) => Codec === 'hevc')!;
    expect(conditionsOf(hevc).VideoRangeType.split('|')).toEqual(expect.arrayContaining(['DOVI', 'DOVIWithEL', 'HDR10Plus', 'HLG']));
  });
});

describe('rangeTypes', () => {
  it('plays profile 8 Dolby Vision as HDR10 without a Dolby Vision decoder', () => {
    expect(rangeTypes({ hdr: ['HDR10'], dolbyVision: [] })).toEqual(expect.arrayContaining(['DOVIWithHDR10', 'HDR10Plus', 'DOVIWithHDR10Plus']));
  });

  it('needs both a decoder and a display for profile 5', () => {
    expect(rangeTypes({ hdr: ['DOVI', 'HDR10'], dolbyVision: [8] })).not.toContain('DOVI');
    expect(rangeTypes({ hdr: ['HDR10'], dolbyVision: [5] })).not.toContain('DOVI');
    expect(rangeTypes({ hdr: ['DOVI'], dolbyVision: [5] })).toContain('DOVI');
  });

  it('needs a profile 7 decoder for the enhancement layer', () => {
    expect(rangeTypes({ hdr: ['DOVI', 'HDR10'], dolbyVision: [5, 8] })).not.toContain('DOVIWithEL');
    expect(rangeTypes({ hdr: ['HDR10'], dolbyVision: [7] })).toEqual(expect.arrayContaining(['DOVIWithEL', 'DOVIWithELHDR10Plus']));
    expect(rangeTypes({ hdr: [], dolbyVision: [7] })).not.toContain('DOVIWithEL');
  });

  it('leaves HDR to the server on an SDR display', () => {
    expect(rangeTypes({ hdr: [], dolbyVision: [] })).toEqual(['SDR', 'DOVIWithSDR']);
  });
});

describe('autoBitrate', () => {
  it('keeps 30 % headroom within 1.5 and 120 Mbit/s', () => {
    expect(autoBitrate(50_000_000)).toBe(35_000_000);
    expect(autoBitrate(1_000_000)).toBe(1_500_000);
    expect(autoBitrate(900_000_000)).toBe(120_000_000);
    expect(autoBitrate(null)).toBe(120_000_000);
  });
});

describe('decoderLine', () => {
  it('summarises a decoder on one line', () => {
    expect(decoderLine(caps.video[1])).toBe('HEVC · 3840×2160 · 10-bit · L5.1 · 2160p30');
    expect(decoderLine(decoder('av1', { hardware: false, tenBit: false, fps2160: 0, fps1080: 30 }))).toMatch(/^AV1 · 3840×2160 · 1080p30 · /);
  });

  it('writes levels the way they are usually written', () => {
    expect(levelName('h264', 51)).toBe('5.1');
    expect(levelName('hevc', 153)).toBe('5.1');
    expect(levelName('hevc', 0)).toBeUndefined();
  });
});
