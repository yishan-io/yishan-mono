/**
 * Preferences Domain public API: the user's app-wide preference stores (display, editor,
 * keybindings, theme). Any Domain may read them; the settings pages edit them.
 */
export {
  type AgentChatWidth,
  type LinkTarget,
  type MarkdownPreviewFontSize,
  type MarkdownPreviewWidth,
  type MarkdownThemePreference,
  displaySettingsStore,
} from "./state/displaySettingsStore";

export { editorSettingsStore } from "./state/editorSettingsStore";
export { keybindingSettingsStore } from "./state/keybindingSettingsStore";
export type { AppThemePreference } from "./state/themePreference";
export { useCodeTheme } from "./hooks/useCodeTheme";
export { AppThemePreferenceProvider, useThemePreference } from "./hooks/useThemePreference";
