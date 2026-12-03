import { getMonacoThemeName, resolveCodeTheme } from "@renderer/ui/codeThemes";
import { editorPreference } from "../queries/editorPreference";
import { useDisplayPreference } from "./usePreference";
import { useThemePreference } from "./useThemePreference";

/**
 * Returns the resolved code theme palette, Monaco theme name, and mode
 * based on the user's code theme family preference and the current app
 * theme mode (from the shared AppThemePreferenceProvider).
 */
export function useCodeTheme() {
  const { themeMode } = useThemePreference();
  const { codeTheme } = useDisplayPreference(editorPreference);

  return {
    palette: resolveCodeTheme(codeTheme, themeMode),
    themeName: getMonacoThemeName(codeTheme, themeMode),
    mode: themeMode,
  };
}
