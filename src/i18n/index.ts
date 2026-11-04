import { getLocales } from 'expo-localization';

import { languages, type Language } from './define';
import { common } from './strings/common';
import { home } from './strings/home';
import { item } from './strings/item';
import { login } from './strings/login';
import { player } from './strings/player';
import { request } from './strings/request';
import { search } from './strings/search';
import { settings } from './strings/settings';
import { states } from './strings/states';

const namespaces = { common, home, item, login, player, request, search, settings, states };

/** The first OS language the app speaks, in the user's order of preference; English otherwise. */
export function pickLanguage(codes: (string | null)[]): Language {
  return codes.map((code) => code?.toLowerCase()).find((code): code is Language => languages.includes(code as Language)) ?? 'en';
}

const deviceLocales = getLocales();
export const language = pickLanguage(deviceLocales.map(({ languageCode }) => languageCode));

/** BCP 47 tag for `Intl` and `toLocale*` formatting, keeping the device's region (e.g. `sv-SE`). */
export const localeTag = deviceLocales.find(({ languageCode }) => languageCode === language)?.languageTag ?? language;

type Strings = { [K in keyof typeof namespaces]: (typeof namespaces)[K]['en'] };

export function stringsFor(lang: Language): Strings {
  return Object.fromEntries(Object.entries(namespaces).map(([name, strings]) => [name, strings[lang]])) as Strings;
}

/**
 * All UI text in the device language, resolved once at startup. Usage: `t.search.placeholder`,
 * `t.item.episodes(3)`. Android restarts the app's activity on a language change.
 */
export const t = stringsFor(language);
