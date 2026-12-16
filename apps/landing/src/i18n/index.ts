import { type Dictionary, en } from "./en";
import type { Locale } from "./locales";
import { zh } from "./zh";

export type { Dictionary } from "./en";
export { htmlLang, type Locale, localePath, locales, type SitePath } from "./locales";

const dictionaries: Record<Locale, Dictionary> = { en, zh };

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}
