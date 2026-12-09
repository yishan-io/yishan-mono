import { getErrorMessage } from "@yishan-io/core";
import { Appearance } from "react-native";

import type { DeviceSettings, ThemeMode } from "@/settings/deviceSettings";
import { settingsStorage } from "@/settings/settingsStorage";
import { useSettingsStore } from "@/state/settingsStore";

/** Lets the phone's native parts (status bar, sheets, keyboard) use the chosen mode too. */
function applyThemeMode(mode: ThemeMode): void {
  Appearance.setColorScheme(mode === "system" ? "unspecified" : mode);
}

function currentSettings(): DeviceSettings {
  const { themeMode } = useSettingsStore.getState();
  return { themeMode };
}

/** Reads the stored preferences at start and applies them. */
export async function restoreSettings(): Promise<void> {
  try {
    const settings = await settingsStorage.load();
    useSettingsStore.getState().setSettings(settings);
    applyThemeMode(settings.themeMode);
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
