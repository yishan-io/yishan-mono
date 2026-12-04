import { SUPPORTED_LANGUAGE_CODES, type SupportedLanguageCode, getSystemLanguage } from "@renderer/i18n";
import { type Preference, toFields } from "../preference";

/** The app language; the system one until the user picks another. */
export const languagePreference: Preference<{ language: SupportedLanguageCode }> = {
  key: "language.settings",
  parse: (stored) => {
    const { language } = toFields(stored);
    return { language: SUPPORTED_LANGUAGE_CODES.find((code) => code === language) ?? getSystemLanguage() };
  },
};
