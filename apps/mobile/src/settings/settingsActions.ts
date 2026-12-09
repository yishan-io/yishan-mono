import { getErrorMessage } from "@yishan-io/core";
import { getLocales } from "expo-localization";
import { Appearance } from "react-native";

import { i18n } from "@/i18n/i18n";
import { registerForPush } from "@/push/pushActions";
import {
  type DeviceSettings,
  type LanguagePreference,
  type ThemeMode,
  resolveLanguage,
} from "@/settings/deviceSettings";
import { settingsStorage } from "@/settings/settingsStorage";
import { useAuthStore } from "@/state/authStore";
import { useSettingsStore } from "@/state/settingsStore";

/** Lets the phone's native parts (status bar, sheets, keyboard) use the chosen mode too. */
function applyThemeMode(mode: ThemeMode): void {
  Appearance.setColorScheme(mode === "system" ? "unspecified" : mode);
}

/** Switches the UI language; the resources are bundled, so this takes effect at once. */
function applyLanguage(preference: LanguagePreference): void {
  void i18n.changeLanguage(resolveLanguage(preference, getLocales()[0]?.languageCode));
}

function currentSettings(): DeviceSettings {
  const { themeMode, language } = useSettingsStore.getState();
  return { themeMode, language };
}

/** Shows the phone's language before the stored preference is read, so a Chinese phone does not flash English. */
export function applyDeviceLanguage(): void {
  applyLanguage("system");
}

/** Reads the stored preferences at start and applies them. */
export async function restoreSettings(): Promise<void> {
  try {
    const settings = await settingsStorage.load();
    useSettingsStore.getState().setSettings(settings);
    applyThemeMode(settings.themeMode);
    applyLanguage(settings.language);
  } catch (error) {
    console.warn(`Reading the stored settings failed: ${getErrorMessage(error)}`);
  }
}

/** Uses a theme mode at once and keeps it for the next start. */
export async function chooseThemeMode(themeMode: ThemeMode): Promise<void> {
  const settings = { ...currentSettings(), themeMode };
  useSettingsStore.getState().setSettings(settings);
  applyThemeMode(themeMode);
  await settingsStorage.save(settings);
}

/** Uses a language at once and keeps it for the next start. */
export async function chooseLanguage(language: LanguagePreference): Promise<void> {
  const settings = { ...currentSettings(), language };
  useSettingsStore.getState().setSettings(settings);
  applyLanguage(language);
  await settingsStorage.save(settings);
  // Pushes are written in the language the phone registered with.
  if (useAuthStore.getState().status === "signedIn") await registerForPush();
}
