import type { AppThemeMode } from "@renderer/ui/theme";
import { type Preference, toFields } from "../preference";

/** The theme the user picked; "system" follows the OS. */
export type AppThemePreference = AppThemeMode | "system";

export const themePreference: Preference<{ theme: AppThemePreference }> = {
  key: "theme.settings",
  parse: (stored) => {
    const { theme } = toFields(stored);
    return { theme: theme === "light" || theme === "dark" ? theme : "system" };
  },
};
