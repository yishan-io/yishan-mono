import type { TranscriptRow } from "@yishan-io/core/agentChat";
import { useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { buildRows, lastTurnError } from "@/agentChat/transcriptRows";
import { useComposerCommands } from "@/agentChat/useComposerCommands";
import { useConversation } from "@/agentChat/useConversation";
import { useConnectionStore } from "@/state/connectionStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import Composer from "@/views/chat/Composer";
import PendingRequestPanel from "@/views/chat/PendingRequestPanel";
import QuestionSetPanel from "@/views/chat/QuestionSetPanel";
import TranscriptRowView from "@/views/chat/TranscriptRowView";
import KeyboardAvoidingArea from "@/views/KeyboardAvoidingArea";

/** A ys conversation following new events live, newest at the bottom, with the message field or the pending question. */
export default function ConversationView({ sessionId }: { sessionId: string }) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const { transcript, error, loadEarlier } = useConversation(sessionId);
  const commands = useComposerCommands(transcript);
  const previousRows = useRef<TranscriptRow[]>([]);
  // The list is inverted so it stays at the bottom as messages arrive.
  const rows = useMemo(() => {
    if (!transcript) return [];
    const built = buildRows(transcript, previousRows.current);
    previousRows.current = built;
    return built.slice().reverse();
  }, [transcript]);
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
  const turnError = lastTurnError(transcript);
  const status = transcript.hasEnded
    ? t("agentChat.ended.message")
    : pendingRequest
      ? t("agentChat.waitingForAnswer")
      : turnError;

  return (
    <KeyboardAvoidingArea>
      <FlatList<TranscriptRow>
        inverted
        data={rows}
        keyExtractor={(row) => row.id}
        renderItem={({ item }) => <TranscriptRowView row={item} />}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          status ? (
            <Text
              style={[
                styles.status,
                { color: pendingRequest ? tokens.colors.tag.amber : turnError ? tokens.colors.tag.red : muted.color },
              ]}
            >
              {status}
            </Text>
          ) : undefined
        }
        ListFooterComponent={
          transcript.hasMore ? (
            <Pressable onPress={loadEarlier} style={styles.earlier} accessibilityRole="button">
              <Text style={[styles.status, { color: tokens.colors.tag.blue }]}>{t("agentChat.loadEarlier")}</Text>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={<Text style={[styles.status, muted]}>{t("agentChat.empty")}</Text>}
      />
      {pendingRequest?.more?.length ? (
        <QuestionSetPanel key={pendingRequest.requestId} sessionId={sessionId} request={pendingRequest} />
      ) : pendingRequest ? (
        <PendingRequestPanel key={pendingRequest.requestId} sessionId={sessionId} request={pendingRequest} />
      ) : (
        <Composer
          sessionId={sessionId}
          isWorking={transcript.isStreaming}
          isEnabled={isConnected && !transcript.hasEnded}
          model={transcript.model}
          // A Claude Code chat on a computer too old to list its models keeps its model.
          canChangeModel={!transcript.isClaude || transcript.sessionModels !== null}
          sessionModels={transcript.sessionModels}
          thinkingLevel={transcript.thinkingLevel}
          isClaude={transcript.isClaude}
          commands={commands}
        />
      )}
    </KeyboardAvoidingArea>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  list: { padding: 16, gap: 14 },
  status: { fontSize: 14, textAlign: "center" },
  earlier: { minHeight: 44, justifyContent: "center" },
});
