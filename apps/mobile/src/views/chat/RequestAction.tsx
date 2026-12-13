import { Pressable, StyleSheet, Text } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";

type Props = { label: string; onPress: () => void; disabled: boolean; tone?: "primary" | "danger" };

/** One of the buttons below a question. */
export default function RequestAction({ label, onPress, disabled, tone }: Props) {
  const tokens = useThemeTokens();
  const isPrimary = tone === "primary";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.action,
        isPrimary
          ? { backgroundColor: disabled ? tokens.colors.borderDefault : tokens.colors.primary }
          : {
              borderWidth: 1,
              borderColor: tokens.colors.borderDefault,
              backgroundColor: tokens.colors.backgroundSurface,
            },
      ]}
      accessibilityRole="button"
    >
      <Text
        style={[
          styles.actionText,
          {
            color: isPrimary
              ? tokens.colors.backgroundSurface
              : tone === "danger"
                ? tokens.colors.tag.red
                : tokens.colors.textPrimary,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  action: { flex: 1, height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  actionText: { fontSize: 16, fontWeight: "600" },
});
