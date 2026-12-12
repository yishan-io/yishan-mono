import { ChevronDown, X } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { errorText } from "@/i18n/errorText";
import { useThemeTokens } from "@/theme/useThemeTokens";
import Icon from "@/views/icon/Icon";
import NewTabButtons from "@/views/workspace/NewTabButtons";
import RecentChatList from "@/views/workspace/RecentChatList";
import SessionIcon from "@/views/workspace/SessionIcon";
import { kindLabel, sessionTitle, statusColor, statusLabel } from "@/views/workspace/sessionStatus";
import type { RecentChat } from "@/workspaces/recentSessions";
import type { SessionKind, WorkspaceSession } from "@/workspaces/workspaceSessions";

type Props = {
  nodeId: string;
  /** The workspace's folder, whose past chats the menu lists. */
  cwd: string;
  sessions: WorkspaceSession[];
  selected: WorkspaceSession | null;
  onSelect: (session: WorkspaceSession) => void;
  onMoveToFront: (session: WorkspaceSession) => void;
  /** New tabs need the connection. */
  canOpenTabs: boolean;
  onNewTab: (kind: SessionKind) => Promise<void>;
  /** Shows the past chat as a tab, or continues it in a new one. */
  onOpenRecent: (chat: RecentChat) => Promise<void>;
  /** Ends the tab's session on the computer. */
  onCloseTab: (session: WorkspaceSession) => Promise<void>;
};

/** The current tab; opening it lists the workspace's sessions in the phone's order, opens new ones and continues past chats. */
export default function TabSwitcher(props: Props) {
  const { sessions, selected, onSelect, onMoveToFront, canOpenTabs, onNewTab, onOpenRecent, onCloseTab } = props;
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [isOpen, setOpen] = useState(false);
  const waitingElsewhere = sessions.filter((session) => session.status === "waiting" && session !== selected).length;
  const border = { borderColor: tokens.colors.borderDefault, backgroundColor: tokens.colors.backgroundSurface };

  const handleSelect = (session: WorkspaceSession) => {
    setOpen(false);
    onSelect(session);
  };
  const handleNewTab = async (kind: SessionKind) => {
    await onNewTab(kind);
    setOpen(false);
  };
  const handleOpenRecent = async (chat: RecentChat) => {
    await onOpenRecent(chat);
    setOpen(false);
  };
  const handleClose = (session: WorkspaceSession) => {
    const title = sessionTitle(session, t);
    Alert.alert(
      t("workspace.tabs.closeTitle", { title }),
      session.kind === "ys" ? t("workspace.tabs.closeChat") : t("workspace.tabs.closeTerminal"),
      [
        { text: t("common.actions.cancel"), style: "cancel" },
        {
          text: t("common.actions.close"),
          style: "destructive",
          onPress: () =>
            void onCloseTab(session).catch((error) =>
              Alert.alert(t("workspace.tabs.closeFailed", { title }), errorText(error, t)),
            ),
        },
      ],
    );
  };

  return (
    <>
      <Pressable
        style={[styles.button, border]}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t("workspace.tabs.switch")}
      >
        {selected ? <SessionIcon kind={selected.kind} status={selected.status} /> : null}
        <Text style={[styles.title, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
          {selected
            ? sessionTitle(selected, t)
            : sessions.length === 0
              ? t("workspace.tabs.none")
              : t("workspace.tabs.choose")}
        </Text>
        {selected ? (
          <Text style={[styles.meta, { color: tokens.colors.textSecondary }]}>{kindLabel(selected.kind, t)}</Text>
        ) : null}
        <View style={styles.spacer} />
        {waitingElsewhere > 0 ? (
          <Text style={[styles.waiting, { color: tokens.colors.tag.amber, borderColor: tokens.colors.tag.amber }]}>
            {t("workspace.tabs.waiting", { count: waitingElsewhere })}
          </Text>
        ) : null}
        {sessions.length > 1 ? (
          <Text style={[styles.meta, { color: tokens.colors.textSecondary }]}>
            {t("sessions.tabs", { count: sessions.length })}
          </Text>
        ) : null}
        <Icon icon={ChevronDown} size="sm" color={tokens.colors.textSecondary} />
      </Pressable>
      <Modal visible={isOpen} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          style={styles.backdrop}
          onPress={() => setOpen(false)}
          accessibilityLabel={t("common.actions.close")}
        />
        <View style={[styles.menu, border, { top: insets.top + 100 }]}>
          <Text style={[styles.menuTitle, { color: tokens.colors.textSecondary }]}>{t("workspace.tabs.hint")}</Text>
          <ScrollView>
            {sessions.map((session) => (
              <Pressable
                key={session.key}
                style={[
                  styles.item,
                  { borderTopColor: tokens.colors.borderDefault },
                  session === selected ? { backgroundColor: tokens.colors.actionSelected } : null,
                ]}
                onPress={() => handleSelect(session)}
                onLongPress={() => onMoveToFront(session)}
                accessibilityRole="button"
                accessibilityState={{ selected: session === selected }}
              >
                <SessionIcon kind={session.kind} status={session.status} />
                <View style={styles.itemText}>
                  <Text style={[styles.itemTitle, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
                    {sessionTitle(session, t)}
                  </Text>
                  <Text style={[styles.itemMeta, { color: statusColor(session.status, tokens) }]}>
                    {kindLabel(session.kind, t)} · {statusLabel(session.status, t)}
                  </Text>
                </View>
                <Pressable
                  style={styles.close}
                  onPress={() => handleClose(session)}
                  disabled={!canOpenTabs}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={t("workspace.tabs.closeLabel", { title: sessionTitle(session, t) })}
                >
                  <Icon icon={X} size="sm" color={tokens.colors.textSecondary} />
                </Pressable>
              </Pressable>
            ))}
            <NewTabButtons isEnabled={canOpenTabs} onNewTab={handleNewTab} />
            <RecentChatList nodeId={props.nodeId} cwd={props.cwd} isEnabled={canOpenTabs} onOpen={handleOpenRecent} />
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
  },
  title: { fontSize: 15, fontWeight: "600", flexShrink: 1 },
  meta: { fontSize: 12 },
  spacer: { flex: 1 },
  waiting: {
    fontSize: 12,
    fontWeight: "600",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(19, 35, 34, 0.35)" },
  menu: {
    position: "absolute",
    left: 16,
    right: 16,
    maxHeight: "70%",
    borderRadius: 14,
    borderWidth: 1,
    overflow: "hidden",
  },
  menuTitle: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6, fontSize: 13, fontWeight: "600" },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 56,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  itemText: { flex: 1, minWidth: 0, gap: 2 },
  close: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  itemTitle: { fontSize: 15, fontWeight: "600" },
  itemMeta: { fontSize: 12 },
});
