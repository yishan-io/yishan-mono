import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { leaveNode } from "@/connection/connectionActions";
import { showNewWorkspace } from "@/newWorkspace/newWorkspaceActions";
import { useConnectionStore } from "@/state/connectionStore";
import { useWorkspaceStore } from "@/state/workspaceStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ConversationView from "@/views/chat/ConversationView";
import NewWorkspaceView from "@/views/newWorkspace/NewWorkspaceView";
import WorkspaceSheetView from "@/views/sheets/WorkspaceSheetView";
import TerminalTabView from "@/views/terminal/TerminalTabView";
import TabSwitcher from "@/views/workspace/TabSwitcher";
import WorkspaceDrawer from "@/views/workspace/WorkspaceDrawer";
import WorkspaceHeader from "@/views/workspace/WorkspaceHeader";
import { closeWorkspace } from "@/workspaces/closeWorkspaceActions";
import { type DrawerProject, indexWorkspaces } from "@/workspaces/drawerSections";
import { openRecentChat } from "@/workspaces/recentSessionActions";
import { closeTab, openNewTab } from "@/workspaces/tabActions";
import {
  moveTabToFront,
  openSession,
  openWorkspace,
  rememberTabOrder,
  selectTab,
  setDrawerOpen,
  showSheet,
  startWorkspace,
} from "@/workspaces/workspaceActions";
import { type WorkspaceSession, orderSessions } from "@/workspaces/workspaceSessions";

type Props = {
  nodeId: string;
  projects: DrawerProject[];
  sessions: WorkspaceSession[];
  /** Shown above the header while the connection is not there. */
  banner: string | null;
};

/** The phone's main screen: one workspace, its session tabs, and the drawer of all workspaces. */
export default function WorkspaceView({ nodeId, projects, sessions, banner }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const { workspaceId, hasStarted, isDrawerOpen, sheet, isNewWorkspaceOpen, tabsByWorkspace } = useWorkspaceStore();
  const insets = useSafeAreaInsets();
  const isConnected = useConnectionStore((state) => state.connectionState === "connected");
  const entry = workspaceId ? indexWorkspaces(projects).get(workspaceId) : undefined;
  const tabs = workspaceId ? tabsByWorkspace[workspaceId] : undefined;

  const ordered = useMemo(
    () =>
      orderSessions(
        sessions.filter((session) => session.workspaceId === workspaceId),
        tabs?.order ?? [],
      ),
    [sessions, workspaceId, tabs?.order],
  );
  const selected = ordered.find((session) => session.key === tabs?.selectedKey) ?? ordered[0] ?? null;
  const orderKey = ordered.map((session) => session.key).join(",");

  useEffect(() => {
    // fire-and-forget: startWorkspace reports through the store.
    if (!hasStarted) void startWorkspace(nodeId, projects);
  }, [hasStarted, nodeId, projects]);

  useEffect(() => {
    if (workspaceId && orderKey) rememberTabOrder(nodeId, workspaceId, orderKey.split(","));
  }, [nodeId, workspaceId, orderKey]);

  const handleSelect = (session: WorkspaceSession) => selectTab(nodeId, session.workspaceId, session.key);
  const handleOpenSession = (session: WorkspaceSession) => void openSession(nodeId, session.workspaceId, session.key);

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: tokens.colors.backgroundSurface }]} edges={["bottom"]}>
      {/* The header's color runs up behind the status bar. */}
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top,
            backgroundColor: tokens.colors.backgroundApp,
            borderBottomColor: tokens.colors.secondary,
          },
        ]}
      >
        {banner ? <Text style={[styles.banner, { color: tokens.colors.tag.amber }]}>{banner}</Text> : null}
        <WorkspaceHeader
          nodeId={nodeId}
          workspace={entry?.workspace ?? null}
          project={entry?.project ?? null}
          hasWaiting={sessions.some((session) => session.status === "waiting")}
          onOpenDrawer={() => setDrawerOpen(true)}
          onShowSheet={showSheet}
        />
        {entry ? (
          <TabSwitcher
            nodeId={nodeId}
            cwd={entry.workspace.localPath}
            sessions={ordered}
            selected={selected}
            onSelect={handleSelect}
            onMoveToFront={(session) => moveTabToFront(nodeId, session.workspaceId, session.key)}
            canOpenTabs={isConnected}
            onNewTab={(kind) => openNewTab(nodeId, entry.workspace, kind)}
            onOpenRecent={(chat) => openRecentChat(nodeId, entry.workspace, chat)}
            onCloseTab={(session) => closeTab(nodeId, session)}
          />
        ) : null}
      </View>
      <View style={styles.content}>
        {!entry ? (
          <Message text={hasStarted ? t("workspace.gone") : ""} />
        ) : !selected ? (
          <Message text={t("workspace.noSessions")} />
        ) : selected.surface === "chat" ? (
          <ConversationView key={selected.sessionId} sessionId={selected.sessionId} />
        ) : (
          <TerminalTabView key={selected.sessionId} sessionId={selected.sessionId} />
        )}
      </View>
      {entry ? (
        <WorkspaceSheetView nodeId={nodeId} workspace={entry.workspace} sheet={sheet} onShow={showSheet} />
      ) : null}
      <WorkspaceDrawer
        nodeId={nodeId}
        isOpen={isDrawerOpen}
        projects={projects}
        sessions={sessions}
        currentWorkspaceId={workspaceId}
        onClose={() => setDrawerOpen(false)}
        onOpenWorkspace={(id) => void openWorkspace(nodeId, id)}
        onOpenSession={handleOpenSession}
        onChangeComputer={leaveNode}
        onNewWorkspace={() => showNewWorkspace(true)}
        onCloseWorkspace={(id, removeBranch) => closeWorkspace(nodeId, projects, id, removeBranch)}
      />
      <NewWorkspaceView nodeId={nodeId} isOpen={isNewWorkspaceOpen} onClose={() => showNewWorkspace(false)} />
    </SafeAreaView>
  );
}

function Message({ text }: { text: string }) {
  const tokens = useThemeTokens();
  return (
    <View style={styles.center}>
      <Text style={[styles.message, { color: tokens.colors.textSecondary }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 8, paddingBottom: 8, gap: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  banner: { fontSize: 13, fontWeight: "600", textAlign: "center", paddingTop: 4 },
  content: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  message: { fontSize: 15, textAlign: "center" },
});
