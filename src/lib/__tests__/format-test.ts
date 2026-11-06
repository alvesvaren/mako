import { formatBitrate, formatBytes, formatClock, formatRate, plainText } from '@/lib/format';
import { TICKS_PER_SECOND } from '@/lib/jellyfin/api';

type Format = typeof import('@/lib/format');

/** Loads `format` as on a device set to `languageTag`, independent of the machine running the tests. */
function formatIn(languageTag: string): Format {
  let format: Format | undefined;
  jest.isolateModules(() => {
    jest.doMock('expo-localization', () => ({ getLocales: () => [{ languageTag, languageCode: languageTag.slice(0, 2) }] }));
    format = require('@/lib/format') as Format;
  });
  if (!format) throw new Error('format did not load');
  return format;
}

/** Intl separates thousands with a no-break space in Swedish; compare with plain spaces. */
const plain = (text: string | undefined) => text?.replace(/[  ]/g, ' ');

describe('formatClock', () => {
  it('shows minutes and seconds under an hour', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(5)).toBe('0:05');
    expect(formatClock(61)).toBe('1:01');
    expect(formatClock(3599)).toBe('59:59');
  });

  it('adds hours from an hour on', () => {
    expect(formatClock(3600)).toBe('1:00:00');
    expect(formatClock(3725)).toBe('1:02:05');
    expect(formatClock(36_000)).toBe('10:00:00');
  });

  it('rounds down and never goes negative', () => {
    expect(formatClock(59.99)).toBe('0:59');
    expect(formatClock(-3)).toBe('0:00');
  });
});

describe.each([
  ['en-US', '7.4', '7.0', '10.0'],
  ['sv-SE', '7,4', '7,0', '10,0'],
])('in %s', (languageTag, rating, whole, ten) => {
  const format = formatIn(languageTag);

  it('formats a rating with one decimal', () => {
    expect(format.formatRating(7.43)).toBe(rating);
    expect(format.formatRating(7)).toBe(whole);
    expect(format.formatRating(9.96)).toBe(ten);
  });

  it('formats a runtime in hours and minutes', () => {
    const minutes = (count: number) => count * 60 * TICKS_PER_SECOND;
    expect(format.formatRuntime(minutes(52))).toBe('52 min');
    expect(format.formatRuntime(minutes(112))).toBe('1 h 52 min');
    expect(format.formatRuntime(minutes(120))).toBe('2 h 0 min');
    expect(format.formatRuntime(minutes(59.6))).toBe('1 h 0 min');
  });

  it('has no runtime when it is unknown', () => {
    expect(format.formatRuntime(undefined)).toBeUndefined();
    expect(format.formatRuntime(null)).toBeUndefined();
    expect(format.formatRuntime(0)).toBeUndefined();
  });
});

describe('formatBitrate', () => {
  it('uses Mbit/s with one decimal under 100', () => {
    expect(formatBitrate(38_400_000, 'en-US')).toBe('38.4 Mbit/s');
    expect(formatBitrate(38_400_000, 'sv-SE')).toBe('38,4 Mbit/s');
    expect(formatBitrate(8_000_000, 'sv-SE')).toBe('8 Mbit/s');
    expect(formatBitrate(1_000_000, 'en-US')).toBe('1 Mbit/s');
  });

  it('drops the decimal from 100 Mbit/s up', () => {
    expect(formatBitrate(120_400_000, 'en-US')).toBe('120 Mbit/s');
    expect(formatBitrate(120_400_000, 'sv-SE')).toBe('120 Mbit/s');
  });

  it('uses kbit/s under a megabit', () => {
    expect(formatBitrate(320_000, 'en-US')).toBe('320 kbit/s');
    expect(formatBitrate(192_500, 'sv-SE')).toBe('193 kbit/s');
  });

  it('moves up a unit when rounding reaches it', () => {
    expect(formatBitrate(999_999, 'en-US')).toBe('1 Mbit/s');
  });
});

describe('formatBytes', () => {
  it('uses decimal units, with one decimal under 100 from MB up', () => {
    expect(formatBytes(14_200_000_000, 'en-US')).toBe('14.2 GB');
    expect(formatBytes(14_200_000_000, 'sv-SE')).toBe('14,2 GB');
    expect(formatBytes(734_000_000, 'en-US')).toBe('734 MB');
    expect(formatBytes(2_500_000, 'sv-SE')).toBe('2,5 MB');
    expect(formatBytes(1_200_000_000_000, 'en-US')).toBe('1.2 TB');
  });

  it('keeps bytes and kilobytes whole', () => {
    expect(formatBytes(0, 'en-US')).toBe('0 B');
    expect(formatBytes(999, 'en-US')).toBe('999 B');
    expect(formatBytes(1000, 'en-US')).toBe('1 kB');
    expect(formatBytes(1500, 'sv-SE')).toBe('2 kB');
  });

  it('stops at terabytes', () => {
    expect(plain(formatBytes(12_000_000_000_000_000, 'en-US'))).toBe('12,000 TB');
    expect(plain(formatBytes(12_000_000_000_000_000, 'sv-SE'))).toBe('12 000 TB');
  });
});

describe('plainText', () => {
  it('turns line breaks into newlines and drops other tags', () => {
    expect(plainText('Abe Tsukasa.<br>Elf mage <i>Frieren</i>')).toBe('Abe Tsukasa.\nElf mage Frieren');
    expect(plainText('One<br/>Two<BR />Three')).toBe('One\nTwo\nThree');
  });

  it('decodes common entities and leaves unknown ones', () => {
    expect(plainText('Tom &amp; Jerry &quot;live&quot; &foo;')).toBe('Tom & Jerry "live" &foo;');
  });

  it('collapses runs of blank lines and trims', () => {
    expect(plainText('<br><br>A<br><br><br><br>B<br>')).toBe('A\n\nB');
  });
});

describe('formatRate', () => {
  it('writes a speed with the language’s decimal mark and no trailing zeros', () => {
    expect(formatRate(1.5, 'sv-SE')).toBe('1,5×');
    expect(formatRate(1.5, 'en-US')).toBe('1.5×');
    expect(formatRate(0.75, 'sv-SE')).toBe('0,75×');
    expect(formatRate(1, 'sv-SE')).toBe('1×');
    expect(formatRate(2, 'en-US')).toBe('2×');
  });
});
