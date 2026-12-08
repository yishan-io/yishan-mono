import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useThemeTokens } from "@/theme/useThemeTokens";

/** Full-screen safe-area page with the app background and centred content. */
export default function ScreenContainer({ children }: { children: ReactNode }) {
  const tokens = useThemeTokens();
  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: tokens.colors.backgroundApp }]}>
      <View style={styles.content}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: "center",
    gap: 16,
    paddingHorizontal: 24,
  },
});
