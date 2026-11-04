import { defineStrings } from './define';
import { language, localeTag } from './index';

/**
 * ISO 639-2 codes (what Jellyfin reports for streams) to ISO 639-1, which `Intl` knows best. The
 * bibliographic variants (`ger`, `fre`…) are not valid BCP 47 tags at all. Norwegian is named
 * plainly rather than as "Bokmål".
 */
const TWO_LETTER: Record<string, string> = {
  ara: 'ar',
  ces: 'cs',
  cze: 'cs',
  chi: 'zh',
  zho: 'zh',
  dan: 'da',
  deu: 'de',
  ger: 'de',
  dut: 'nl',
  nld: 'nl',
  ell: 'el',
  gre: 'el',
  eng: 'en',
  est: 'et',
  fin: 'fi',
  fra: 'fr',
  fre: 'fr',
  heb: 'he',
  hin: 'hi',
  hrv: 'hr',
  hun: 'hu',
  ice: 'is',
  isl: 'is',
  ind: 'id',
  ita: 'it',
  jpn: 'ja',
  kor: 'ko',
  may: 'ms',
  msa: 'ms',
  nob: 'no',
  nor: 'no',
  per: 'fa',
  fas: 'fa',
  pol: 'pl',
  por: 'pt',
  ron: 'ro',
  rum: 'ro',
  rus: 'ru',
  slk: 'sk',
  slo: 'sk',
  spa: 'es',
  srp: 'sr',
  swe: 'sv',
  tha: 'th',
  tur: 'tr',
  ukr: 'uk',
  vie: 'vi',
};

/** Used when the JS engine lacks `Intl.DisplayNames`. */
const fallback = defineStrings({
  en: {
    ar: 'Arabic',
    cs: 'Czech',
    zh: 'Chinese',
    da: 'Danish',
    de: 'German',
    nl: 'Dutch',
    el: 'Greek',
    en: 'English',
    et: 'Estonian',
    fi: 'Finnish',
    fr: 'French',
    he: 'Hebrew',
    hi: 'Hindi',
    hr: 'Croatian',
    hu: 'Hungarian',
    is: 'Icelandic',
    id: 'Indonesian',
    it: 'Italian',
    ja: 'Japanese',
    ko: 'Korean',
    ms: 'Malay',
    no: 'Norwegian',
    fa: 'Persian',
    pl: 'Polish',
    pt: 'Portuguese',
    ro: 'Romanian',
    ru: 'Russian',
    sk: 'Slovak',
    es: 'Spanish',
    sr: 'Serbian',
    sv: 'Swedish',
    th: 'Thai',
    tr: 'Turkish',
    uk: 'Ukrainian',
    vi: 'Vietnamese',
  },
  sv: {
    ar: 'Arabiska',
    cs: 'Tjeckiska',
    zh: 'Kinesiska',
    da: 'Danska',
    de: 'Tyska',
    nl: 'Nederländska',
    el: 'Grekiska',
    en: 'Engelska',
    et: 'Estniska',
    fi: 'Finska',
    fr: 'Franska',
    he: 'Hebreiska',
    hi: 'Hindi',
    hr: 'Kroatiska',
    hu: 'Ungerska',
    is: 'Isländska',
    id: 'Indonesiska',
    it: 'Italienska',
    ja: 'Japanska',
    ko: 'Koreanska',
    ms: 'Malajiska',
    no: 'Norska',
    fa: 'Persiska',
    pl: 'Polska',
    pt: 'Portugisiska',
    ro: 'Rumänska',
    ru: 'Ryska',
    sk: 'Slovakiska',
    es: 'Spanska',
    sr: 'Serbiska',
    sv: 'Svenska',
    th: 'Thailändska',
    tr: 'Turkiska',
    uk: 'Ukrainska',
    vi: 'Vietnamesiska',
  },
})[language];

/** Hermes may not ship `Intl.DisplayNames`; constructed once, if at all. */
const displayNames = (() => {
  try {
    return typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames([localeTag], { type: 'language', fallback: 'none' }) : undefined;
  } catch {
    return undefined;
  }
})();

const capitalize = (name: string) => name.charAt(0).toLocaleUpperCase(localeTag) + name.slice(1);

const cache = new Map<string, string | undefined>();

function lookup(code: string) {
  const short = TWO_LETTER[code] ?? code;
  try {
    const name = displayNames?.of(short);
    // Engines without data for a code echo it back.
    if (name && name.toLowerCase() !== short) return capitalize(name);
  } catch {
    // An invalid tag throws a RangeError; the table below may still know it.
  }
  return (fallback as Record<string, string>)[short];
}

/**
 * The name of a language in the app's language (`swe` → "Svenska" in Swedish, "Swedish" in English),
 * from an ISO 639-1 or 639-2 code. Undefined for codes it cannot name, such as `und`, so callers can
 * fall back to the server's label.
 */
export function languageName(code: string | null | undefined) {
  const key = code?.toLowerCase();
  if (!key || key === 'und' || key === 'mul' || key === 'zxx') return undefined;
  if (!cache.has(key)) cache.set(key, lookup(key));
  return cache.get(key);
}
