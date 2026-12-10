import type { ToolCardModel } from "@yishan-io/core/agentChat";
import { Check, LoaderCircle, X } from "lucide-react-native";
import { StyleSheet, Text, View } from "react-native";

import { summarizeToolArguments } from "@/agentChat/toolSummary";
import { MONO_FONT } from "@/markdown/markdownStyles";
import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon from "@/views/icon/Icon";

/** One tool call in a group: its state, its name and what it acted on. */
export default function ToolCallRow({ card }: { card: ToolCardModel }) {
  const tokens = useThemeTokens();
  const summary = summarizeToolArguments(card.toolCall.arguments);
  const name = card.agentLabel ? `${card.toolCall.name} · ${card.agentLabel}` : card.toolCall.name;
  return (
    <View style={styles.row}>
      {card.isPending ? (
        <Icon icon={LoaderCircle} size="sm" color={tokens.colors.tag.blue} spin />
      ) : card.isError ? (
        <Icon icon={X} size="sm" color={tokens.colors.tag.red} />
      ) : (
        <Icon icon={Check} size="sm" color={tokens.colors.textSecondary} />
      )}
      <Text style={[styles.name, { color: tokens.colors.textPrimary }]}>{name}</Text>
      {summary ? (
        <Text style={[styles.summary, { color: tokens.colors.textSecondary }]} numberOfLines={1}>
          {summary}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32 },
  name: { fontSize: 13, fontWeight: "600" },
  summary: { flex: 1, fontFamily: MONO_FONT, fontSize: 12 },
});
