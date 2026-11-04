type LanguageNames = typeof import('@/i18n/language-names');

/** Loads `language-names` as on a device set to `languageTag`, optionally on an engine without `Intl.DisplayNames`. */
function namesIn(languageTag: string, { displayNames = true } = {}): LanguageNames['languageName'] {
  const original = Intl.DisplayNames;
  let names: LanguageNames | undefined;
  try {
    if (!displayNames) delete (Intl as { DisplayNames?: unknown }).DisplayNames;
    jest.isolateModules(() => {
      jest.doMock('expo-localization', () => ({ getLocales: () => [{ languageTag, languageCode: languageTag.slice(0, 2) }] }));
      names = require('@/i18n/language-names') as LanguageNames;
    });
  } finally {
    (Intl as { DisplayNames?: unknown }).DisplayNames = original;
  }
  if (!names) throw new Error('language-names did not load');
  return names.languageName;
}

/** Every ISO 639-2 code the module maps, terminologic and bibliographic. */
const CODES = [
  'ara', 'ces', 'cze', 'chi', 'zho', 'dan', 'deu', 'ger', 'dut', 'nld', 'ell', 'gre', 'eng', 'est', 'fin', 'fra', 'fre', 'heb',
  'hin', 'hrv', 'hun', 'ice', 'isl', 'ind', 'ita', 'jpn', 'kor', 'may', 'msa', 'nob', 'nor', 'per', 'fas', 'pol', 'por', 'ron',
  'rum', 'rus', 'slk', 'slo', 'spa', 'srp', 'swe', 'tha', 'tur', 'ukr', 'vie',
];

describe.each([
  ['en-US', { swe: 'Swedish', ger: 'German', deu: 'German', nob: 'Norwegian', eng: 'English', fre: 'French' }],
  ['sv-SE', { swe: 'Svenska', ger: 'Tyska', deu: 'Tyska', nob: 'Norska', eng: 'Engelska', fre: 'Franska' }],
])('in %s', (languageTag, expected) => {
  const withIntl = namesIn(languageTag);
  const withoutIntl = namesIn(languageTag, { displayNames: false });

  it.each([
    ['with Intl.DisplayNames', withIntl],
    ['without Intl.DisplayNames', withoutIntl],
  ])('names ISO 639-2 codes, bibliographic ones too, %s', (_, languageName) => {
    for (const [code, name] of Object.entries(expected)) expect(languageName(code)).toBe(name);
  });

  it.each([
    ['with Intl.DisplayNames', withIntl],
    ['without Intl.DisplayNames', withoutIntl],
  ])('reads codes regardless of case and takes ISO 639-1 too, %s', (_, languageName) => {
    expect(languageName('SWE')).toBe(expected.swe);
    expect(languageName('sv')).toBe(expected.swe);
  });

  it.each([
    ['with Intl.DisplayNames', withIntl],
    ['without Intl.DisplayNames', withoutIntl],
  ])('names nothing for undetermined, multiple, missing or unknown codes, %s', (_, languageName) => {
    for (const code of ['und', 'mul', 'zxx', '', null, undefined, 'qqq', 'not a code']) expect(languageName(code)).toBeUndefined();
  });

  it('names languages outside its own table only through Intl.DisplayNames', () => {
    expect(withIntl('la')).toEqual(expect.any(String));
    expect(withoutIntl('la')).toBeUndefined();
  });

  it('names every mapped code with or without Intl.DisplayNames', () => {
    for (const code of CODES) {
      expect(withIntl(code)).toEqual(expect.stringMatching(/^\p{Lu}/u));
      expect(withoutIntl(code)).toEqual(expect.stringMatching(/^\p{Lu}/u));
    }
  });
});
