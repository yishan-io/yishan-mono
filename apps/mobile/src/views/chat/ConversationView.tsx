import type { AgentSessionMessage } from "@yishan-io/core/daemon";
import { useMemo } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { useConversation } from "@/agentChat/useConversation";
import { useThemeTokens } from "@/theme/useThemeTokens";
import MessageView from "@/views/chat/MessageView";

/** A ys conversation, read-only, following new events live; newest at the bottom. */
export default function ConversationView({ sessionId }: { sessionId: string }) {
  const tokens = useThemeTokens();
  const { transcript, error, loadEarlier } = useConversation(sessionId);
  // The list is inverted so it stays at the bottom as messages arrive.
  const messages = useMemo(() => (transcript ? transcript.messages.slice().reverse() : []), [transcript]);
  const muted = { color: tokens.colors.textSecondary };

  if (!transcript) {
    return (
      <View style={styles.center}>
        {error ? (
          <Text style={[styles.status, muted]}>{error}</Text>
        ) : (
          <ActivityIndicator color={tokens.colors.primary} />
        )}
      </View>
    );
  }

  const status = transcript.hasEnded
    ? "This session ended."
    : transcript.isWaiting
      ? "Waiting for your answer. Answering from the phone comes later."
      : transcript.isStreaming
        ? "Working…"
        : null;

  return (
    <FlatList<AgentSessionMessage>
      inverted
      data={messages}
      keyExtractor={(message) => message.messageId}
      renderItem={({ item }) => <MessageView message={item} />}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        status ? (
          <Text style={[styles.status, { color: transcript.isWaiting ? tokens.colors.tag.amber : muted.color }]}>
            {status}
          </Text>
        ) : undefined
      }
      ListFooterComponent={
        transcript.hasMore ? (
          <Pressable onPress={loadEarlier} style={styles.earlier} accessibilityRole="button">
            <Text style={[styles.status, { color: tokens.colors.tag.blue }]}>Show earlier messages</Text>
          </Pressable>
        ) : undefined
      }
      ListEmptyComponent={<Text style={[styles.status, muted]}>No messages yet.</Text>}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  list: { padding: 16, gap: 14 },
  status: { fontSize: 14, textAlign: "center" },
  earlier: { minHeight: 44, justifyContent: "center" },
});
