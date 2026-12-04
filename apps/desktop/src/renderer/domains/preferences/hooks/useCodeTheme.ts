import { getMonacoThemeName, resolveCodeTheme } from "@renderer/ui/codeThemes";
import { editorPreference } from "../queries/editorPreference";
import { useDisplayPreference } from "./usePreference";
import { useThemePreference } from "./useThemePreference";

/** The code colors, Monaco theme and mode of the picked code theme in the current app theme. */
export function useCodeTheme() {
  const { themeMode } = useThemePreference();
  const { codeTheme } = useDisplayPreference(editorPreference);

  return {
    palette: resolveCodeTheme(codeTheme, themeMode),
    themeName: getMonacoThemeName(codeTheme, themeMode),
    mode: themeMode,
  };
}
