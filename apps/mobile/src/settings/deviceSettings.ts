/** How the app picks light or dark: with the phone, or always one of them. */
export type ThemeMode = "system" | "light" | "dark";

/** Preferences kept on this phone only; they are not synced to the computer. */
export type DeviceSettings = { themeMode: ThemeMode };

export const THEME_MODES: readonly ThemeMode[] = ["system", "light", "dark"];

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = { themeMode: "system" };

function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === "string" && (THEME_MODES as readonly string[]).includes(value);
}

/** Reads stored settings; anything missing or unknown keeps its default. */
export function parseDeviceSettings(raw: string | null): DeviceSettings {
  if (!raw) return DEFAULT_DEVICE_SETTINGS;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return DEFAULT_DEVICE_SETTINGS;
    const themeMode = "themeMode" in value && isThemeMode(value.themeMode) ? value.themeMode : "system";
    return { themeMode };
  } catch {
    return DEFAULT_DEVICE_SETTINGS;
  }
}

/** The color scheme a theme mode shows, given the phone's own. */
export function resolveColorScheme(mode: ThemeMode, systemScheme: string | null | undefined): "light" | "dark" {
  if (mode !== "system") return mode;
  return systemScheme === "dark" ? "dark" : "light";
}
