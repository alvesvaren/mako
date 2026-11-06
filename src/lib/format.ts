import { localeTag, t } from '@/i18n';

import { TICKS_PER_SECOND } from './jellyfin/api';

/** `m:ss` under an hour, `h:mm:ss` above. */
export function formatClock(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** A runtime from Jellyfin ticks, such as "1 h 52 min"; undefined when unknown. */
export function formatRuntime(ticks: number | null | undefined) {
  if (!ticks) return undefined;
  const minutes = Math.round(ticks / TICKS_PER_SECOND / 60);
  return t.item.runtime(Math.floor(minutes / 60), minutes % 60);
}

const ratingFormat = new Intl.NumberFormat(localeTag, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** A community rating with one decimal in the device's notation: "7.4", or "7,4" in Swedish. */
export const formatRating = (rating: number) => ratingFormat.format(rating);

/** A playback speed such as `1,5×`, in the app's language. */
export const formatRate = (rate: number, locale = localeTag) => `${rate.toLocaleString(locale, { maximumFractionDigits: 2 })}×`;

const decimal = (value: number, locale: string, digits: number) =>
  value.toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** `38,4 Mbit/s` from bits per second; under one megabit in kbit/s. */
export function formatBitrate(bitsPerSecond: number, locale: string) {
  // Compared after rounding, so 999 999 bit/s reads "1 Mbit/s" rather than "1 000 kbit/s".
  if (Math.round(bitsPerSecond / 1000) < 1000) return `${decimal(bitsPerSecond / 1000, locale, 0)} kbit/s`;
  return `${decimal(bitsPerSecond / 1_000_000, locale, bitsPerSecond < 100_000_000 ? 1 : 0)} Mbit/s`;
}

/** `14,2 GB` from bytes, in decimal units like the TV's own storage settings. */
export function formatBytes(bytes: number, locale: string) {
  const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(units.length - 1, Math.max(0, Math.floor(Math.log10(Math.max(bytes, 1)) / 3)));
  const value = bytes / 1000 ** exponent;
  return `${decimal(value, locale, value < 100 && exponent > 1 ? 1 : 0)} ${units[exponent]}`;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Overviews from metadata providers can carry HTML (`<br>`, `<i>`, `&amp;`); this keeps the text. */
export function plainText(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(\w+);/g, (entity, name: string) => ENTITIES[name.toLowerCase()] ?? entity)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
