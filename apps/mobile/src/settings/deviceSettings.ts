import { SUPPORTED_LANGUAGE_CODES, type SupportedLanguageCode } from "@/i18n/i18n";

/** How the app picks light or dark: with the phone, or always one of them. */
export type ThemeMode = "system" | "light" | "dark";

/** The app's language: the phone's, or always one of the app's languages. */
export type LanguagePreference = "system" | SupportedLanguageCode;

/** Preferences kept on this phone only; they are not synced to the computer. */
export type DeviceSettings = { themeMode: ThemeMode; language: LanguagePreference };

export const THEME_MODES: readonly ThemeMode[] = ["system", "light", "dark"];
export const LANGUAGE_PREFERENCES: readonly LanguagePreference[] = ["system", ...SUPPORTED_LANGUAGE_CODES];

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = { themeMode: "system", language: "system" };

function isOneOf<T extends string>(choices: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (choices as readonly string[]).includes(value);
}

/** Reads stored settings; anything missing or unknown keeps its default. */
export function parseDeviceSettings(raw: string | null): DeviceSettings {
  if (!raw) return DEFAULT_DEVICE_SETTINGS;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return DEFAULT_DEVICE_SETTINGS;
    const themeMode = "themeMode" in value && isOneOf(THEME_MODES, value.themeMode) ? value.themeMode : "system";
    const language = "language" in value && isOneOf(LANGUAGE_PREFERENCES, value.language) ? value.language : "system";
    return { themeMode, language };
  } catch {
    return DEFAULT_DEVICE_SETTINGS;
  }
}

/** The color scheme a theme mode shows, given the phone's own. */
export function resolveColorScheme(mode: ThemeMode, systemScheme: string | null | undefined): "light" | "dark" {
  if (mode !== "system") return mode;
  return systemScheme === "dark" ? "dark" : "light";
}

/** The language a preference shows, given the phone's language code: Chinese for zh, else English. */
export function resolveLanguage(
  preference: LanguagePreference,
  deviceLanguage: string | null | undefined,
): SupportedLanguageCode {
  if (preference !== "system") return preference;
  return deviceLanguage?.toLowerCase().startsWith("zh") ? "zh" : "en";
}
