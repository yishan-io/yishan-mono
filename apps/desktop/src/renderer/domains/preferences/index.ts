/**
 * Preferences Domain public API: how user settings are read and changed (`usePreference`,
 * `getPreference`, `updatePreference`), and the settings that several Domains share. A setting
 * of one Domain lives in that Domain.
 */

export { useAppLanguage } from "./hooks/useAppLanguage";
export { useCodeTheme } from "./hooks/useCodeTheme";
export { useDocumentTheme } from "./hooks/useDocumentTheme";
export { useDisplayPreference, usePreference } from "./hooks/usePreference";
export { useThemePreference } from "./hooks/useThemePreference";
export { type Preference, toFields } from "./preference";
export { editorPreference } from "./queries/editorPreference";
export { externalAppPreference } from "./queries/externalAppPreference";
export { hotkeyPreference } from "./queries/hotkeyPreference";
export { languagePreference } from "./queries/languagePreference";
export { getPreference, PREFERENCE_SCOPE } from "./queries/preferenceQueries";
export { type AppThemePreference, themePreference } from "./queries/themePreference";
export { updatePreference } from "./updatePreference";
