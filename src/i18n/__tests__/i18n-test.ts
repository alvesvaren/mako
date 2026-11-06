import { describe, expect, it } from 'vitest';
import { pickLanguage, stringsFor } from '@/i18n';

describe('pickLanguage', () => {
  it('takes the first OS language the app speaks', () => {
    expect(pickLanguage(['sv', 'en'])).toBe('sv');
    expect(pickLanguage(['de', 'sv', 'en'])).toBe('sv');
    expect(pickLanguage(['en', 'sv'])).toBe('en');
  });

  it('falls back to English for unsupported or unknown languages', () => {
    expect(pickLanguage(['nb', 'da'])).toBe('en');
    expect(pickLanguage([null])).toBe('en');
    expect(pickLanguage([])).toBe('en');
  });

  it('ignores case in language codes', () => {
    expect(pickLanguage(['SV'])).toBe('sv');
  });
});

describe('strings', () => {
  const en = stringsFor('en');
  const sv = stringsFor('sv');

  // The typecheck enforces this too; the test catches casts and `any` that slip past it.
  it('has the same keys and kinds of values in every language', () => {
    for (const namespace of Object.keys(en) as (keyof typeof en)[]) {
      const shape = (strings: Record<string, unknown>) => Object.entries(strings).map(([key, value]) => `${key}:${typeof value}`).sort();
      expect(shape(sv[namespace])).toEqual(shape(en[namespace]));
    }
  });

  it('has no empty translations', () => {
    for (const strings of [en, sv]) {
      for (const namespace of Object.values(strings)) {
        for (const value of Object.values(namespace as Record<string, unknown>)) {
          if (typeof value === 'string') expect(value.trim()).not.toBe('');
        }
      }
    }
  });
});
