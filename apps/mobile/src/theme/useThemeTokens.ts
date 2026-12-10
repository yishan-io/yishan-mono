import { type ReactNativeThemeTokens, createReactNativeThemeTokens } from "@yishan-io/design-tokens/react-native";
import { useMemo } from "react";
import { useColorScheme } from "react-native";

import { resolveColorScheme } from "@/settings/deviceSettings";
import { useSettingsStore } from "@/state/settingsStore";

/** Design tokens for the chosen theme mode: the phone's light/dark mode, or the one picked in settings. */
export function useThemeTokens(): ReactNativeThemeTokens {
  const scheme = useColorScheme();
  const themeMode = useSettingsStore((state) => state.themeMode);
  const mode = resolveColorScheme(themeMode, scheme);
  return useMemo(() => createReactNativeThemeTokens(mode), [mode]);
}
