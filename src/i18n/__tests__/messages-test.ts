import { describe, expect, it } from 'vitest';
import { stringsFor } from '@/i18n';

/** Sample arguments by parameter name, optional values left out too. A new parameter name needs a sample here. */
const SAMPLES: Record<string, unknown[]> = {
  address: ['https://seerr.example.com'],
  collection: ['The Lord of the Rings Collection'],
  date: ['14 Nov'],
  day: ['tomorrow', 'Fri 14 Nov'],
  duration: ['2 h'],
  episode: ['S1:E2', 3],
  host: ['jf.example.com', undefined],
  library: ['Movies'],
  mbit: [85, undefined],
  position: ['12:34'],
  profiles: ['5, 7, 8'],
  reason: ['Series Quota exceeded.'],
  seasons: [[2], [1, 3]],
  server: ['jf.example.com'],
  type: ['vaapi'],
  user: ['Alve', null, undefined],
};

/** Parameters that take a number; counts that pick plurals are tried. */
const COUNTS = [0, 1, 2, 5];
const NUMBERS = new Set(['channels', 'count', 'hours', 'minutes', 'number', 'season', 'value']);

/** Parameter names of a function as written, so each gets a fitting sample. */
const paramsOf = (fn: (...args: never[]) => unknown) =>
  (/^\(?([^)=]*)\)?\s*=>/.exec(fn.toString())?.[1] ?? /^[^(]*\(([^)]*)\)/.exec(fn.toString())?.[1] ?? '')
    .split(',')
    .map((param) => param.trim().split(/[\s:=]/)[0])
    .filter(Boolean);

/** Every combination worth trying: each sample for each parameter, and the counts that pick plurals. */
function argumentSets(params: string[]): unknown[][] {
  const options = params.map((param) => {
    const samples = NUMBERS.has(param) ? COUNTS : SAMPLES[param];
    if (!samples) throw new Error(`No sample for a parameter named "${param}"`);
    return samples;
  });
  const longest = Math.max(1, ...options.map((values) => values.length));
  return Array.from({ length: longest }, (_, i) => options.map((values) => values[i % values.length]));
}

describe('messages with values', () => {
  for (const lang of ['en', 'sv'] as const) {
    it(`give text for sample values in ${lang}`, () => {
      const strings = stringsFor(lang);
      let checked = 0;
      for (const [namespace, messages] of Object.entries(strings)) {
        for (const [key, message] of Object.entries(messages as Record<string, unknown>)) {
          if (typeof message !== 'function') continue;
          for (const args of argumentSets(paramsOf(message as (...args: never[]) => unknown))) {
            const text: unknown = (message as (...args: unknown[]) => unknown)(...args);
            expect({ message: `${namespace}.${key}(${JSON.stringify(args)})`, text }).toEqual({
              message: `${namespace}.${key}(${JSON.stringify(args)})`,
              text: expect.stringMatching(/\S/),
            });
            expect(text).not.toMatch(/undefined|NaN|\[object/);
            checked++;
          }
        }
      }
      expect(checked).toBeGreaterThan(10);
    });
  }
});
