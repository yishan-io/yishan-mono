import { TYPOGRAPHY_TOKENS } from "@yishan-io/design-tokens";
import { createCssThemeVariables } from "@yishan-io/design-tokens/v1/css";
import { useLayoutEffect } from "react";
import { editorPreference } from "../queries/editorPreference";
import { useDisplayPreference } from "./usePreference";
import { useThemePreference } from "./useThemePreference";

/** Gives the document the CSS variables of the theme and the editor font size. */
export function useDocumentTheme() {
  const { themeMode } = useThemePreference();
  const { fontSize } = useDisplayPreference(editorPreference);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.colorScheme = themeMode;
    root.setAttribute("data-app-theme-mode", themeMode);
    for (const [property, value] of Object.entries(createCssThemeVariables(themeMode))) {
      root.style.setProperty(property, value);
    }
    root.style.setProperty("--yishan-font-mono", TYPOGRAPHY_TOKENS.monoFontFamily);
  }, [themeMode]);

  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--yishan-color-editor-font-size-px", `${fontSize}px`);
  }, [fontSize]);
}
