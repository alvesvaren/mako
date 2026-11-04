import { localeTag, t } from '@/i18n';
import { languageName } from '@/i18n/language-names';
import { formatBitrate } from '@/lib/format';
import { channelLayoutOf, humanizeReason, reasonKeyOf, type PlayMethod } from '@/lib/playback-info';

/** Words for the player's technical values; the mapping itself lives in `lib/playback-info`. */

export const METHOD_NAMES: Record<PlayMethod, string> = {
  DirectPlay: t.player.directPlay,
  DirectStream: t.player.directStream,
  Transcode: t.player.transcode,
};

export const METHOD_DETAILS: Record<PlayMethod, string> = {
  DirectPlay: t.player.directPlayDetail,
  DirectStream: t.player.directStreamDetail,
  Transcode: t.player.transcodeDetail,
};

/** A transcode reason in words; ones this app does not know yet are shown as the server names them. */
export function reasonText(reason: string) {
  const key = reasonKeyOf(reason);
  return key ? t.player[key] : humanizeReason(reason);
}

const NAMED_LAYOUTS: Record<string, string> = { mono: t.player.mono, stereo: t.player.stereo };

/** `Stereo`, `5.1`. */
export function channelsText(layout: string | null | undefined, channels?: number | null) {
  const name = channelLayoutOf(layout, channels);
  return name && (NAMED_LAYOUTS[name] ?? name);
}

/** A stream's language in words, else the server's label for it. */
export const languageText = (code: string | null | undefined, label: string | undefined) => languageName(code) ?? label;

export const bitrateText = (bitsPerSecond: number | null | undefined) => (bitsPerSecond ? formatBitrate(bitsPerSecond, localeTag) : undefined);

/** Parts joined into one quiet line, skipping the missing ones. */
export const line = (...parts: (string | 0 | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');
