import type { Automation } from "@yishan-io/core/daemon/generated";
import { Pressable, StyleSheet, Text } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import AutomationSummary from "@/views/automations/AutomationSummary";

type Props = { automation: Automation; onPress: (automationId: string) => void };

/** One automation in the list: its name, then its state, trigger and runs. */
export default function AutomationRow({ automation, onPress }: Props) {
  const tokens = useThemeTokens();
  return (
    <Pressable
      onPress={() => onPress(automation.id)}
      style={({ pressed }) => [styles.row, pressed ? { backgroundColor: tokens.colors.actionHover } : null]}
      accessibilityRole="button"
    >
      <Text style={[styles.name, { color: tokens.colors.textPrimary }]} numberOfLines={2}>
        {automation.name}
      </Text>
      <AutomationSummary automation={automation} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, paddingVertical: 10, gap: 6, minHeight: 52 },
  name: { fontSize: 15, fontWeight: "600" },
});
