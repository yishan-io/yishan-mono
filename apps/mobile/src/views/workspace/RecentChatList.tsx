import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { errorText } from "@/i18n/errorText";
import { formatTimeAgo } from "@/i18n/formatTimeAgo";
import { useThemeTokens } from "@/theme/useThemeTokens";
import SessionIcon from "@/views/workspace/SessionIcon";
import { kindLabel } from "@/views/workspace/sessionStatus";
import { recentChatsQueryOptions } from "@/workspaces/queries";
import type { RecentChat } from "@/workspaces/recentSessions";

type Props = {
  nodeId: string;
  /** The workspace's folder. */
  cwd: string;
  isEnabled: boolean;
  /** Opens the chat; the menu closes once it resolves. */
  onOpen: (chat: RecentChat) => Promise<void>;
};

/** The workspace's past ys and Claude Code chats, newest first; a tap continues one, one at a time. */
export default function RecentChatList({ nodeId, cwd, isEnabled, onOpen }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const { data: chats, error, refetch } = useQuery({ ...recentChatsQueryOptions(nodeId, cwd), enabled: isEnabled });
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const now = Date.now();
  const note = [styles.note, { color: tokens.colors.textSecondary }];
  const failure = [styles.note, { color: tokens.colors.tag.red }];

  const open = async (chat: RecentChat) => {
    setPendingId(chat.sessionId);
    setOpenError(null);
    try {
      await onOpen(chat);
    } catch (reason) {
      setOpenError(errorText(reason, t));
    } finally {
      setPendingId(null);
    }
  };

  const body = () => {
    if (!chats && error) {
      return (
        <Pressable onPress={() => void refetch()} style={styles.retry} accessibilityRole="button">
          <Text style={failure}>{errorText(error, t)}</Text>
          <Text style={[styles.note, { color: tokens.colors.tag.blue }]}>{t("common.actions.tryAgain")}</Text>
        </Pressable>
      );
    }
    if (!chats) return isEnabled ? <ActivityIndicator style={styles.loading} color={tokens.colors.primary} /> : null;
    if (chats.length === 0) return <Text style={note}>{t("workspace.tabs.recentEmpty")}</Text>;
    return chats.map((chat) => (
      <Pressable
        key={`${chat.kind}:${chat.sessionId}`}
        style={styles.row}
        onPress={() => void open(chat)}
        disabled={!isEnabled || pendingId !== null}
        accessibilityRole="button"
        accessibilityHint={kindLabel(chat.kind, t)}
      >
        {pendingId === chat.sessionId ? (
          <ActivityIndicator size="small" />
        ) : (
          <SessionIcon kind={chat.kind} status="idle" />
        )}
        <Text style={[styles.rowTitle, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
          {chat.title || t("sessions.newChat")}
        </Text>
        <Text style={[styles.time, { color: tokens.colors.textSecondary }]}>
          {formatTimeAgo(chat.timestamp, now, t)}
        </Text>
      </Pressable>
    ));
  };

  return (
    <View style={[styles.section, { borderTopColor: tokens.colors.borderDefault }]}>
      <Text style={[styles.title, { color: tokens.colors.textSecondary }]}>{t("workspace.tabs.recent")}</Text>
      {openError ? <Text style={failure}>{openError}</Text> : null}
      {body()}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10 },
  title: { fontSize: 13, fontWeight: "600", paddingBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  rowTitle: { flex: 1, fontSize: 15 },
  time: { fontSize: 12 },
  note: { fontSize: 13, paddingVertical: 4 },
  retry: { minHeight: 44, justifyContent: "center" },
  loading: { alignSelf: "flex-start", paddingVertical: 10 },
});
