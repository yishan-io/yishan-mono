import { StyleSheet, View } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";

/** A small round mark: filled in the primary color when active, outlined when not. */
export default function StatusDot({ isActive }: { isActive: boolean }) {
  const tokens = useThemeTokens();
  return (
    <View
      style={[
        styles.dot,
        {
          borderColor: isActive ? tokens.colors.primary : tokens.colors.textSecondary,
          backgroundColor: isActive ? tokens.colors.primary : "transparent",
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
  },
});
