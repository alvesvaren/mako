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
