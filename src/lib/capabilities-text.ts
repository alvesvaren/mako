import { t } from '@/i18n';

import type { Capabilities, VideoDecoder } from '../../modules/mako-codecs';
import { codecName } from './playback-info';

const HDR_NAMES: Record<string, string> = { DOVI: 'Dolby Vision', HDR10: 'HDR10', HDR10Plus: 'HDR10+', HLG: 'HLG' };

/** Jellyfin's level number as written: H.264 51 and HEVC 153 are both 5.1. */
export function levelName(codec: string, level: number) {
  if (!level) return undefined;
  return (codec === 'hevc' ? level / 30 : level / 10).toFixed(1);
}

/** One decoder on a line: `HEVC · 4096×2304 · 10-bit · L5.1 · 2160p60`. */
export function decoderLine({ codec, maxWidth, maxHeight, tenBit, maxLevel, fps1080, fps2160, hardware }: VideoDecoder) {
  const level = levelName(codec, maxLevel);
  const rate = fps2160 ? `2160p${fps2160}` : fps1080 ? `1080p${fps1080}` : undefined;
  return [
    codecName(codec),
    `${maxWidth}×${maxHeight}`,
    tenBit ? '10-bit' : undefined,
    level ? `L${level}` : undefined,
    rate,
    hardware ? undefined : t.settings.supportSoftware,
  ]
    .filter(Boolean)
    .join(' · ');
}

const list = (items: string[]) => (items.length ? items.join(', ') : t.settings.supportNone);

/** Label and text for each line of the playback support summary in Settings. */
export function supportRows({ video, dolbyVision, hdr, audio, passthrough, maxChannels }: Capabilities) {
  return [
    { label: t.settings.supportVideo, value: video.map(decoderLine).join('\n') || t.settings.supportNone },
    { label: t.settings.supportDolbyVision, value: dolbyVision.length ? t.settings.supportProfiles(dolbyVision.join(', ')) : t.settings.supportNone },
    { label: t.settings.supportHdr, value: list(hdr.map((type) => HDR_NAMES[type] ?? type)) },
    { label: t.settings.supportAudio, value: list(audio.map(codecName)) },
    {
      label: t.settings.supportPassthrough,
      value: `${list(passthrough.map(codecName))} · ${t.settings.supportChannels(maxChannels)}`,
    },
  ];
}
