import i18next from "i18next";
import { initReactI18next } from "react-i18next";

import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

/** The app's languages, the same codes as the desktop's. */
export const SUPPORTED_LANGUAGE_CODES = ["en", "zh"] as const;
export type SupportedLanguageCode = (typeof SUPPORTED_LANGUAGE_CODES)[number];

export const resources = {
  en: { translation: en },
  zh: { translation: zh },
} as const;

/**
 * The app's i18next instance. It starts in English; settingsActions switches it to the
 * device language or the user's choice before the first screen shows.
 */
export const i18n = i18next.createInstance();

void i18n.use(initReactI18next).init({
  resources,
  lng: "en",
  fallbackLng: "en",
  initAsync: false,
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});
