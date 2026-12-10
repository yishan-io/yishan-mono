import type { TranscriptRow } from "@yishan-io/core/agentChat";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { useThemeTokens } from "@/theme/useThemeTokens";
import AgentTurnView from "@/views/chat/AgentTurnView";

/** One transcript row: the user's message, an assistant turn, a sub-agent's end, or a result without its call. */
export default function TranscriptRowView({ row }: { row: TranscriptRow }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const muted = { color: tokens.colors.textSecondary };
  switch (row.kind) {
    case "user":
      return (
        <View style={[styles.userBubble, { backgroundColor: tokens.colors.actionSelected }]}>
          <Text style={[styles.userText, { color: tokens.colors.textPrimary }]} selectable>
            {row.text}
          </Text>
        </View>
      );
    case "turn":
      return <AgentTurnView turn={row} />;
    case "completion":
      return (
        <Text style={[styles.note, row.completion.status === "failed" ? { color: tokens.colors.tag.red } : muted]}>
          {row.completion.agentName} {t(`agentChat.subagentCompletion.${row.completion.status}`)}
        </Text>
      );
    case "toolResult":
      return (
        <Text style={[styles.note, row.isError ? { color: tokens.colors.tag.red } : muted]} numberOfLines={3}>
          {row.isError ? t("agentChat.toolFailed", { toolName: row.toolName }) : `${row.toolName}: ${row.text}`}
        </Text>
      );
  }
}

const styles = StyleSheet.create({
  userBubble: {
    alignSelf: "flex-end",
    maxWidth: "85%",
    borderRadius: 16,
    borderBottomRightRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  userText: { fontSize: 15, lineHeight: 22 },
  note: { fontSize: 13, lineHeight: 19 },
});
