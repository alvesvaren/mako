import { buildDeviceProfile, rangeTypes } from '@/lib/jellyfin/device-profile';

const caps = {
  video: [
    { codec: 'h264', maxWidth: 1920, maxHeight: 1080, tenBit: false },
    { codec: 'hevc', maxWidth: 3840, maxHeight: 2160, tenBit: true },
  ],
  audio: ['aac', 'ac3'],
  passthrough: ['eac3', 'truehd'],
  maxChannels: 8,
  hdr: ['HDR10'],
  dolbyVision: false,
};

describe('buildDeviceProfile', () => {
  it('direct-plays only the decoders the TV has, plus passthrough audio', () => {
    const [direct] = buildDeviceProfile(caps).DirectPlayProfiles;
    expect(direct.VideoCodec).toBe('h264,hevc');
    expect(direct.AudioCodec.split(',')).toEqual(expect.arrayContaining(['ac3', 'eac3', 'truehd', 'flac']));
    expect(direct.AudioCodec).not.toContain('dts');
  });

  it('limits size, bit depth and HDR per codec', () => {
    const [h264, hevc] = buildDeviceProfile(caps).CodecProfiles;
    expect(h264.Conditions).toContainEqual(expect.objectContaining({ Property: 'VideoBitDepth', Value: '8' }));
    expect(h264.Conditions).toContainEqual(expect.objectContaining({ Property: 'Height', Value: '1080' }));
    expect(hevc.Conditions).toContainEqual(expect.objectContaining({ Property: 'VideoRangeType', Value: 'SDR|DOVIWithSDR|HDR10|DOVIWithHDR10' }));
  });

  it('transcodes to codecs the TV has', () => {
    const [transcode] = buildDeviceProfile({ ...caps, video: [caps.video[0]], audio: [], passthrough: [] }).TranscodingProfiles;
    expect(transcode.VideoCodec).toBe('h264');
    expect(transcode.AudioCodec).toBe('aac');
    expect(transcode.MaxAudioChannels).toBe('2');
  });

  it('falls back to the MediaTek profile without the native module', () => {
    const [direct] = buildDeviceProfile(null).DirectPlayProfiles;
    expect(direct.VideoCodec).toBe('h264,hevc,vp9,av1,mpeg4,mpeg2video');
  });
});

describe('rangeTypes', () => {
  it('needs both a decoder and a display for profile 5 Dolby Vision', () => {
    expect(rangeTypes({ hdr: ['DOVI', 'HDR10'], dolbyVision: false })).not.toContain('DOVI');
    expect(rangeTypes({ hdr: ['DOVI'], dolbyVision: true })).toContain('DOVI');
  });
});
