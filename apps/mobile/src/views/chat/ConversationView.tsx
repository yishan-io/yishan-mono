import type { AgentSessionMessage } from "@yishan-io/core/daemon";
import { useMemo } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useConversation } from "@/agentChat/useConversation";
import { useConnectionStore } from "@/state/connectionStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import Composer from "@/views/chat/Composer";
import MessageView from "@/views/chat/MessageView";
import PendingRequestPanel from "@/views/chat/PendingRequestPanel";

/** A ys conversation following new events live, newest at the bottom, with the message field or the pending question. */
export default function ConversationView({ sessionId }: { sessionId: string }) {
  const tokens = useThemeTokens();
  const { transcript, error, loadEarlier } = useConversation(sessionId);
  // The list is inverted so it stays at the bottom as messages arrive.
  const messages = useMemo(() => (transcript ? transcript.messages.slice().reverse() : []), [transcript]);
  const muted = { color: tokens.colors.textSecondary };
  const isConnected = useConnectionStore((state) => state.connectionState === "connected");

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

  const { pendingRequest } = transcript;
  const status = transcript.hasEnded
    ? "This session ended."
    : pendingRequest
      ? "Waiting for your answer."
      : transcript.isStreaming
        ? "Working…"
        : null;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={100}
    >
      <FlatList<AgentSessionMessage>
        inverted
        data={messages}
        keyExtractor={(message) => message.messageId}
        renderItem={({ item }) => <MessageView message={item} />}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          status ? (
            <Text style={[styles.status, { color: pendingRequest ? tokens.colors.tag.amber : muted.color }]}>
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
      {pendingRequest ? (
        <PendingRequestPanel key={pendingRequest.requestId} sessionId={sessionId} request={pendingRequest} />
      ) : (
        <Composer
          sessionId={sessionId}
          isWorking={transcript.isStreaming}
          isEnabled={isConnected && !transcript.hasEnded}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  list: { padding: 16, gap: 14 },
  status: { fontSize: 14, textAlign: "center" },
  earlier: { minHeight: 44, justifyContent: "center" },
});
