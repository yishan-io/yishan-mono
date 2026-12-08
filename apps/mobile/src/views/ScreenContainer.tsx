import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useThemeTokens } from "@/theme/useThemeTokens";

type ScreenContainerProps = {
  children: ReactNode;
  /** `center` (default) for short screens, `top` for lists. */
  align?: "center" | "top";
};

/** Full-screen safe-area page with the app background. */
export default function ScreenContainer({ children, align = "center" }: ScreenContainerProps) {
  const tokens = useThemeTokens();
  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: tokens.colors.backgroundApp }]}>
      <View style={[styles.content, align === "top" ? styles.top : styles.center]}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    flex: 1,
    gap: 16,
    paddingHorizontal: 24,
  },
  center: {
    justifyContent: "center",
  },
  top: {
    justifyContent: "flex-start",
    paddingTop: 16,
  },
});
