/** `m:ss` under an hour, `h:mm:ss` above. */
export function formatClock(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

const decimal = (value: number, locale: string, digits: number) =>
  value.toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** `38,4 Mbit/s` from bits per second; under one megabit in kbit/s. */
export function formatBitrate(bitsPerSecond: number, locale: string) {
  if (bitsPerSecond < 1_000_000) return `${decimal(bitsPerSecond / 1000, locale, 0)} kbit/s`;
  return `${decimal(bitsPerSecond / 1_000_000, locale, bitsPerSecond < 100_000_000 ? 1 : 0)} Mbit/s`;
}

/** `14,2 GB` from bytes, in decimal units like the TV's own storage settings. */
export function formatBytes(bytes: number, locale: string) {
  const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(units.length - 1, Math.max(0, Math.floor(Math.log10(Math.max(bytes, 1)) / 3)));
  const value = bytes / 1000 ** exponent;
  return `${decimal(value, locale, value < 100 && exponent > 1 ? 1 : 0)} ${units[exponent]}`;
}
