import { type ReactNativeThemeTokens, createReactNativeThemeTokens } from "@yishan-io/design-tokens/react-native";
import { useMemo } from "react";
import { useColorScheme } from "react-native";

/** Design tokens for the system light/dark mode. */
export function useThemeTokens(): ReactNativeThemeTokens {
  const scheme = useColorScheme();
  const mode = scheme === "dark" ? "dark" : "light";
  return useMemo(() => createReactNativeThemeTokens(mode), [mode]);
}
