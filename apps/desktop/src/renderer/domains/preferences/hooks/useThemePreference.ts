import { useMediaQuery } from "@mui/material";
import type { AppThemeMode } from "@renderer/ui/theme";
import { themePreference } from "../queries/themePreference";
import { useDisplayPreference } from "./usePreference";

/** The theme the user picked, and the light or dark mode it means now. */
export function useThemePreference() {
  const { theme } = useDisplayPreference(themePreference);
  const systemPrefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  const themeMode: AppThemeMode = theme !== "system" ? theme : systemPrefersDark ? "dark" : "light";
  return { themePreference: theme, themeMode };
}
