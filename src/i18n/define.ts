export const languages = ['en', 'sv'] as const;
export type Language = (typeof languages)[number];

type Message = string | ((...args: never[]) => string);

/**
 * One namespace of UI text. English is the source of truth: Swedish must have the same keys and the
 * same function signatures, so a missing or mistyped translation fails the typecheck.
 * Use functions for anything with values or plurals: `episodes: (count: number) => …`.
 */
export function defineStrings<T extends Record<string, Message>>(strings: { en: T; sv: NoInfer<T> }) {
  return strings;
}
