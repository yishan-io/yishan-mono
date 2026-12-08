import { Pressable, StyleSheet, Text } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";

type ActionButtonProps = {
  label: string;
  onPress: () => void;
  isDisabled?: boolean;
  variant?: "primary" | "secondary";
};

/** A full-width button in the app's primary or outlined style. */
export default function ActionButton({ label, onPress, isDisabled = false, variant = "primary" }: ActionButtonProps) {
  const tokens = useThemeTokens();
  const isPrimary = variant === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          borderRadius: tokens.shape.borderRadiusMd,
          borderColor: isPrimary ? tokens.colors.primary : tokens.colors.borderDefault,
          backgroundColor: isPrimary ? tokens.colors.primary : tokens.colors.backgroundSurface,
          opacity: isDisabled ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.label,
          {
            color: isPrimary ? tokens.colors.backgroundSurface : tokens.colors.textPrimary,
            fontSize: tokens.typography.bodyFontSize + 2,
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignSelf: "stretch",
    alignItems: "center",
    borderWidth: 1,
    paddingVertical: 14,
  },
  label: {
    fontWeight: "600",
  },
});
