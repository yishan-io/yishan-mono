/**
 * Settings feature public API.
 */

export { useCodeTheme } from "./hooks/useCodeTheme";
export { daemonInfoQueries } from "./queries/daemonInfoQueries";
export { AppThemePreferenceProvider, useThemePreference } from "./hooks/useThemePreference";
export type { AppThemePreference } from "./state/themePreference";

export { editorSettingsStore } from "./state/editorSettingsStore";
export { displaySettingsStore } from "./state/displaySettingsStore";
export { keybindingSettingsStore } from "./state/keybindingSettingsStore";

export {
  getDaemonInfo,
  getDaemonLog,
  getDaemonQuitOnExit,
  restartDaemon,
  setDaemonQuitOnExit,
  type DaemonInfoResult,
  type DaemonLogResult,
  type DaemonRestartResult,
} from "./host/daemonHost";

export { SettingsView } from "./features/settings-shell/SettingsView";
export type { CustomizeFocusItemId } from "./features/settings-shell/settingsSearchCatalog";
