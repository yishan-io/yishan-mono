import { Pressable, StyleSheet, Text, View } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";

type Props = {
  options: { title: string; description?: string }[];
  isMultiple: boolean;
  picked: string[];
  disabled: boolean;
  onPick: (title: string) => void;
};

/** The options of a question: one tap answers a single choice; several are ticked and then confirmed. */
export default function RequestChoices({ options, isMultiple, picked, disabled, onPick }: Props) {
  const tokens = useThemeTokens();
  return (
    <View style={styles.list}>
      {options.map((option) => {
        const isPicked = picked.includes(option.title);
        return (
          <Pressable
            key={option.title}
            onPress={() => onPick(option.title)}
            disabled={disabled}
            style={[
              styles.option,
              {
                backgroundColor: tokens.colors.backgroundSurface,
                borderColor: isPicked ? tokens.colors.primary : tokens.colors.borderDefault,
                borderWidth: isPicked ? 2 : 1,
              },
            ]}
            accessibilityRole={isMultiple ? "checkbox" : "button"}
            accessibilityState={isMultiple ? { checked: isPicked } : undefined}
          >
            {isMultiple ? (
              <View
                style={[
                  styles.box,
                  { borderColor: isPicked ? tokens.colors.primary : tokens.colors.textSecondary },
                  isPicked ? { backgroundColor: tokens.colors.primary } : null,
                ]}
              />
            ) : null}
            <View style={styles.text}>
              <Text style={[styles.title, { color: tokens.colors.textPrimary }]}>{option.title}</Text>
              {option.description ? (
                <Text style={[styles.description, { color: tokens.colors.textSecondary }]}>{option.description}</Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  option: {
    minHeight: 48,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  box: { width: 18, height: 18, borderRadius: 4, borderWidth: 2 },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 15 },
  description: { fontSize: 13 },
});
