/**
 * Preferences Domain public API: the user's settings, read and changed with `usePreference`,
 * `getPreference` and `updatePreference`, and the Stores not moved to them yet (display, editor, keybindings, theme). Any Domain may read them; the settings pages edit them.
 */
export {
  type AgentChatWidth,
  type LinkTarget,
  type MarkdownPreviewFontSize,
  type MarkdownPreviewWidth,
  type MarkdownThemePreference,
  displaySettingsStore,
} from "./state/displaySettingsStore";

export { getPreference, updatePreference } from "./preferenceValues";
export { externalAppPreference } from "./externalAppPreference";
export { notificationPreference } from "./notificationPreference";
export { usePreference } from "./hooks/usePreference";
export { type GitBranchPrefixMode, workspacePreference } from "./workspacePreference";
export { editorSettingsStore } from "./state/editorSettingsStore";
export { keybindingSettingsStore } from "./state/keybindingSettingsStore";
export type { AppThemePreference } from "./state/themePreference";
export { useCodeTheme } from "./hooks/useCodeTheme";
export { AppThemePreferenceProvider, useThemePreference } from "./hooks/useThemePreference";
