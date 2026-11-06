import { describe, expect, it } from 'vitest';
import { stringsFor } from '@/i18n';
import type { MediaSource, MediaStream, TranscodingInfo } from '@/lib/jellyfin/playback';
import {
  channelLayoutOf,
  codecName,
  humanizeReason,
  liveDeliveryOf,
  playMethodOf,
  queryParam,
  rangeName,
  reasonKeyOf,
  resolutionName,
  subtitleRenderingOf,
  TRANSCODE_REASONS,
  transcodeReasonsOf,
  transcodeTargetOf,
} from '@/lib/playback-info';

const stream = (fields: Partial<MediaStream> & Pick<MediaStream, 'Type' | 'Index'>): MediaStream => fields;

/** An MKV with HEVC video, AAC as the default audio and DTS as the second. */
const source = (fields: Partial<MediaSource> = {}): MediaSource => ({
  Id: 'source',
  SupportsDirectPlay: false,
  SupportsDirectStream: false,
  Container: 'mkv',
  DefaultAudioStreamIndex: 1,
  MediaStreams: [
    stream({ Type: 'Video', Index: 0, Codec: 'hevc' }),
    stream({ Type: 'Audio', Index: 1, Codec: 'aac' }),
    stream({ Type: 'Audio', Index: 2, Codec: 'dts' }),
    stream({ Type: 'Subtitle', Index: 3, Codec: 'subrip' }),
  ],
  ...fields,
});

/** A transcoding URL as Jellyfin writes it: flags joined by `, ` and URL-encoded. */
const transcodingUrl = (reasons: string[], params: Record<string, string> = {}) => {
  const query = {
    DeviceId: 'device',
    MediaSourceId: 'source',
    VideoCodec: 'hevc,h264',
    AudioCodec: 'aac,ac3,eac3',
    SegmentContainer: 'mp4',
    ...params,
    ...(reasons.length ? { TranscodeReasons: reasons.join(', ') } : {}),
  };
  const pairs = Object.entries(query).map(([key, value]) => `${key}=${encodeURIComponent(value)}`);
  return `/videos/item/master.m3u8?${pairs.join('&')}`;
};

describe('playMethodOf', () => {
  it('plays directly whenever the server allows it, whatever else it offers', () => {
    expect(playMethodOf(source({ SupportsDirectPlay: true }))).toBe('DirectPlay');
    expect(playMethodOf(source({ SupportsDirectPlay: true, TranscodingUrl: transcodingUrl(['VideoCodecNotSupported']) }))).toBe('DirectPlay');
  });

  it('streams directly without a transcoding URL', () => {
    expect(playMethodOf(source({ SupportsDirectStream: true }))).toBe('DirectStream');
  });

  it('calls a container-only change with copied codecs a remux', () => {
    expect(playMethodOf(source({ TranscodingUrl: transcodingUrl(['ContainerNotSupported']) }))).toBe('DirectStream');
  });

  it('transcodes when any reason concerns the streams, even alongside the container', () => {
    expect(playMethodOf(source({ TranscodingUrl: transcodingUrl(['ContainerNotSupported', 'AudioCodecNotSupported']) }))).toBe('Transcode');
    expect(playMethodOf(source({ TranscodingUrl: transcodingUrl(['VideoRangeTypeNotSupported']) }))).toBe('Transcode');
  });

  it('transcodes when the target codecs leave out the source’s', () => {
    expect(playMethodOf(source({ TranscodingUrl: transcodingUrl(['ContainerNotSupported'], { VideoCodec: 'h264' }) }))).toBe('Transcode');
    expect(playMethodOf(source({ TranscodingUrl: transcodingUrl(['ContainerNotSupported'], { AudioCodec: 'ac3' }) }))).toBe('Transcode');
  });

  it('checks the audio stream the URL picks over the default one', () => {
    const picksDts = transcodingUrl(['ContainerNotSupported'], { AudioStreamIndex: '2' });
    expect(playMethodOf(source({ TranscodingUrl: picksDts }))).toBe('Transcode');
    const picksAac = transcodingUrl(['ContainerNotSupported'], { AudioStreamIndex: '1' });
    expect(playMethodOf(source({ TranscodingUrl: picksAac, DefaultAudioStreamIndex: 2 }))).toBe('DirectStream');
  });

  it('falls back to the default audio when the URL’s index is empty', () => {
    const url = transcodingUrl(['ContainerNotSupported'], { AudioStreamIndex: '' });
    expect(playMethodOf(source({ TranscodingUrl: url, DefaultAudioStreamIndex: 2 }))).toBe('Transcode');
    expect(playMethodOf(source({ TranscodingUrl: url, DefaultAudioStreamIndex: 1 }))).toBe('DirectStream');
  });

  it('counts stream index 0', () => {
    const url = transcodingUrl(['ContainerNotSupported'], { AudioStreamIndex: '0' });
    const audioFirst = source({ MediaStreams: [stream({ Type: 'Audio', Index: 0, Codec: 'truehd' }), stream({ Type: 'Video', Index: 1, Codec: 'hevc' })] });
    expect(playMethodOf({ ...audioFirst, TranscodingUrl: url })).toBe('Transcode');
  });

  it('compares codecs regardless of case', () => {
    const upper = source({ MediaStreams: [stream({ Type: 'Video', Index: 0, Codec: 'HEVC' }), stream({ Type: 'Audio', Index: 1, Codec: 'AAC' })] });
    expect(playMethodOf({ ...upper, TranscodingUrl: transcodingUrl(['ContainerNotSupported']) })).toBe('DirectStream');
  });

  it('copies a source without audio or without codec info', () => {
    const silent = source({ MediaStreams: [stream({ Type: 'Video', Index: 0, Codec: 'hevc' })] });
    expect(playMethodOf({ ...silent, TranscodingUrl: transcodingUrl(['ContainerNotSupported']) })).toBe('DirectStream');
    expect(playMethodOf(source({ MediaStreams: null, TranscodingUrl: transcodingUrl(['ContainerNotSupported']) }))).toBe('DirectStream');
  });

  it('assumes a transcode when the URL gives no reason', () => {
    expect(playMethodOf(source({ TranscodingUrl: transcodingUrl([]) }))).toBe('Transcode');
  });
});

describe('liveDeliveryOf', () => {
  const live = (fields: Partial<TranscodingInfo>): TranscodingInfo => ({ TranscodeReasons: [], ...fields }) as TranscodingInfo;

  it('keeps the prediction until the session is known', () => {
    expect(liveDeliveryOf('Transcode', null)).toBe('Transcode');
    expect(liveDeliveryOf('DirectStream', undefined)).toBe('DirectStream');
  });

  it('never overrides direct play, which has no encoder session', () => {
    expect(liveDeliveryOf('DirectPlay', live({ IsVideoDirect: false, IsAudioDirect: false }))).toBe('DirectPlay');
  });

  it('lets the session settle a remux against a transcode', () => {
    expect(liveDeliveryOf('Transcode', live({ IsVideoDirect: true, IsAudioDirect: true }))).toBe('DirectStream');
    expect(liveDeliveryOf('DirectStream', live({ IsVideoDirect: true, IsAudioDirect: false }))).toBe('Transcode');
    expect(liveDeliveryOf('DirectStream', live({ IsVideoDirect: false, IsAudioDirect: true }))).toBe('Transcode');
  });

  it('reads an unknown copy flag as a transcode', () => {
    expect(liveDeliveryOf('DirectStream', live({ IsVideoDirect: true, IsAudioDirect: null }))).toBe('Transcode');
  });
});

describe('transcode reasons', () => {
  it('reads the reasons from Jellyfin’s comma-and-space list', () => {
    expect(transcodeReasonsOf(transcodingUrl(['ContainerNotSupported', 'AudioCodecNotSupported']))).toEqual(['ContainerNotSupported', 'AudioCodecNotSupported']);
    expect(transcodeReasonsOf('/x?transcodeReasons=VideoLevelNotSupported')).toEqual(['VideoLevelNotSupported']);
  });

  it('has none without a URL or the parameter', () => {
    expect(transcodeReasonsOf(undefined)).toEqual([]);
    expect(transcodeReasonsOf('/x?TranscodeReasons=')).toEqual([]);
    expect(transcodeReasonsOf('/x')).toEqual([]);
  });

  it('keys known reasons and leaves unknown ones to be humanized', () => {
    expect(reasonKeyOf('VideoCodecNotSupported')).toBe('reasonVideoCodecNotSupported');
    expect(reasonKeyOf('SomeNewHDRReason')).toBeUndefined();
    expect(humanizeReason('SomeNewHDRReason')).toBe('Some new HDR reason');
    expect(humanizeReason('Video10BitNotSupported')).toBe('Video10 bit not supported');
  });

  it('has words for every known reason in every language', () => {
    for (const lang of ['en', 'sv'] as const) {
      const { player } = stringsFor(lang);
      for (const reason of TRANSCODE_REASONS) {
        const key = reasonKeyOf(reason);
        expect(key && player[key]).toEqual(expect.stringMatching(/\S/));
      }
    }
  });
});

describe('queryParam', () => {
  it('matches names regardless of case and decodes values', () => {
    expect(queryParam('/x?videoCodec=h264%2Chevc', 'VideoCodec')).toBe('h264,hevc');
    expect(queryParam('/x?Title=Signs+%26+Songs', 'title')).toBe('Signs & Songs');
  });

  it('ignores the fragment and handles missing values', () => {
    expect(queryParam('/x?a=1#b=2', 'b')).toBeUndefined();
    expect(queryParam('/x?a=1#frag', 'a')).toBe('1');
    expect(queryParam('/x?flag', 'flag')).toBe('');
    expect(queryParam(null, 'a')).toBeUndefined();
  });
});

describe('transcodeTargetOf', () => {
  it('reads codecs in order of preference and bitrates', () => {
    expect(transcodeTargetOf(transcodingUrl(['VideoBitrateNotSupported'], { VideoBitrate: '8000000', AudioBitrate: '384000' }))).toEqual({
      videoCodecs: ['hevc', 'h264'],
      audioCodecs: ['aac', 'ac3', 'eac3'],
      videoBitrate: 8_000_000,
      audioBitrate: 384_000,
      burnedSubtitle: undefined,
    });
  });

  it('names the burned-in subtitle only when the server encodes it, index 0 included', () => {
    expect(transcodeTargetOf('/x?SubtitleMethod=Encode&SubtitleStreamIndex=0').burnedSubtitle).toBe(0);
    expect(transcodeTargetOf('/x?SubtitleMethod=Hls&SubtitleStreamIndex=3').burnedSubtitle).toBeUndefined();
    expect(transcodeTargetOf('/x?SubtitleStreamIndex=3').burnedSubtitle).toBeUndefined();
  });

  it('is empty without a URL', () => {
    expect(transcodeTargetOf(undefined)).toEqual({ videoCodecs: [], audioCodecs: [], videoBitrate: undefined, audioBitrate: undefined, burnedSubtitle: undefined });
  });
});

describe('subtitleRenderingOf', () => {
  const subtitle = (DeliveryMethod?: string | null, Index = 3) => stream({ Type: 'Subtitle', Index, DeliveryMethod });

  it('says who draws a subtitle', () => {
    expect(subtitleRenderingOf(subtitle('Encode'), undefined)).toBe('burnedIn');
    expect(subtitleRenderingOf(subtitle('External'), undefined)).toBe('overlay');
    expect(subtitleRenderingOf(subtitle('Embed'), undefined)).toBe('player');
    expect(subtitleRenderingOf(subtitle('Hls'), undefined)).toBe('player');
    expect(subtitleRenderingOf(subtitle(null), undefined)).toBe('player');
  });

  it('calls the subtitle the URL burns in burned in, whatever its own delivery says', () => {
    expect(subtitleRenderingOf(subtitle('External', 3), 3)).toBe('burnedIn');
    expect(subtitleRenderingOf(subtitle('Embed', 0), 0)).toBe('burnedIn');
    expect(subtitleRenderingOf(subtitle('External', 4), 3)).toBe('overlay');
  });
});

describe('names for technical values', () => {
  it('names resolutions by width, so cropped films keep their class', () => {
    expect(resolutionName(3840, 2160)).toBe('4K');
    expect(resolutionName(3840, 1600)).toBe('4K');
    expect(resolutionName(2560, 1440)).toBe('1440p');
    expect(resolutionName(1920, 800)).toBe('1080p');
    expect(resolutionName(1280, 720)).toBe('720p');
    expect(resolutionName(720, 576)).toBe('576p');
  });

  it('has no resolution without both sides', () => {
    expect(resolutionName(null, 1080)).toBeUndefined();
    expect(resolutionName(1920, 0)).toBeUndefined();
  });

  it('writes video ranges the usual way and drops Unknown', () => {
    expect(rangeName('HDR10Plus')).toBe('HDR10+');
    expect(rangeName('DOVIWithHDR10')).toBe('Dolby Vision · HDR10');
    expect(rangeName('SDR')).toBe('SDR');
    expect(rangeName('SomethingNew')).toBe('SomethingNew');
    expect(rangeName('Unknown')).toBeUndefined();
    expect(rangeName(null)).toBeUndefined();
  });

  it('names channel layouts, guessing from the count when there is no layout', () => {
    expect(channelLayoutOf('5.1(side)')).toBe('5.1');
    expect(channelLayoutOf('stereo', 2)).toBe('stereo');
    expect(channelLayoutOf(null, 6)).toBe('5.1');
    expect(channelLayoutOf('', 8)).toBe('7.1');
    expect(channelLayoutOf(undefined, 3)).toBe('3 ch');
    expect(channelLayoutOf(null, null)).toBeUndefined();
    expect(channelLayoutOf(null, 0)).toBeUndefined();
  });

  it('names codecs the usual way', () => {
    expect(codecName('hevc')).toBe('HEVC');
    expect(codecName('H264')).toBe('H.264');
    expect(codecName('pgssub')).toBe('PGS');
    expect(codecName('pcm_s24le')).toBe('PCM');
    expect(codecName('mystery')).toBe('MYSTERY');
  });
});
