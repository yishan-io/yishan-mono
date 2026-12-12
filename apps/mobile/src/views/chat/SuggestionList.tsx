import type { SlashCommand } from "@yishan-io/core/agentChat";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";

type Props = { items: SlashCommand[]; onPick: (item: SlashCommand) => void };

/** The commands or subagents that match the word being typed, above the message field; a tap completes the word. */
export default function SuggestionList({ items, onPick }: Props) {
  const tokens = useThemeTokens();
  const secondary = { color: tokens.colors.textSecondary };
  return (
    <ScrollView
      style={[
        styles.list,
        { borderColor: tokens.colors.borderDefault, backgroundColor: tokens.colors.backgroundSurface },
      ]}
      // The keyboard stays: the user goes on typing after the pick.
      keyboardShouldPersistTaps="always"
    >
      {items.map((item) => (
        <Pressable
          key={item.id}
          onPress={() => onPick(item)}
          style={({ pressed }) => [styles.item, pressed ? { backgroundColor: tokens.colors.actionSelected } : null]}
          accessibilityRole="button"
        >
          <Text style={styles.line} numberOfLines={1}>
            <Text style={[styles.title, { color: tokens.colors.textPrimary }]}>{item.title}</Text>
            {item.argumentHint ? <Text style={[styles.hint, secondary]}> {item.argumentHint}</Text> : null}
          </Text>
          {item.description ? (
            <Text style={[styles.hint, secondary]} numberOfLines={1}>
              {item.description}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  list: { maxHeight: 220, flexGrow: 0, borderWidth: 1, borderRadius: 12 },
  item: { minHeight: 48, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 6, gap: 2 },
  line: { fontSize: 15 },
  title: { fontSize: 15, fontWeight: "600" },
  hint: { fontSize: 13 },
});
