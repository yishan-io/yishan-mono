import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { router } from "expo-router";
import { ListTodo, Plus, Settings, Workflow } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { errorText } from "@/i18n/errorText";
import { shortNodeId } from "@/nodes/nodes";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ComputerIcon from "@/views/icon/ComputerIcon";
import Icon from "@/views/icon/Icon";
import ProjectIcon from "@/views/icon/ProjectIcon";
import DrawerWorkspaceRow from "@/views/workspace/DrawerWorkspaceRow";
import SessionIcon from "@/views/workspace/SessionIcon";
import { kindLabel, sessionTitle } from "@/views/workspace/sessionStatus";
import { useDrawerSlide } from "@/views/workspace/useDrawerSlide";
import { type DrawerProject, indexWorkspaces, workspaceLabel } from "@/workspaces/drawerSections";
import { type WorkspaceSession, waitingSessions } from "@/workspaces/workspaceSessions";

/** The panel covers most of a phone's width, as the desktop's left pane would, up to a tablet-friendly maximum. */
const PANEL_SHARE = 0.86;
const PANEL_MAX_WIDTH = 360;

type Props = {
  nodeId: string;
  isOpen: boolean;
  projects: DrawerProject[];
  sessions: WorkspaceSession[];
  currentWorkspaceId: string | null;
  onClose: () => void;
  onOpenWorkspace: (workspaceId: string) => void;
  onOpenSession: (session: WorkspaceSession) => void;
  onChangeComputer: () => void;
  onNewWorkspace: () => void;
  onCloseWorkspace: (workspaceId: string, removeBranch: boolean) => Promise<void>;
};

/** The desktop's left pane on the phone: sessions waiting for the user, then workspaces by project; a folder is one row. */
export default function WorkspaceDrawer(props: Props) {
  const { nodeId, isOpen, projects, sessions, currentWorkspaceId, onClose } = props;
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const panelWidth = Math.min(useWindowDimensions().width * PANEL_SHARE, PANEL_MAX_WIDTH);
  const { isMounted, panelStyle, scrimStyle } = useDrawerSlide(isOpen, panelWidth);
  const waiting = waitingSessions(sessions);
  const workspaces = indexWorkspaces(projects);
  const sessionsOf = (workspaceId: string) => sessions.filter((session) => session.workspaceId === workspaceId);
  const projectName = [styles.projectName, { color: tokens.colors.textSecondary }];
  // As the desktop's close dialog, whose "also remove the branch" is checked at first.
  const askToClose = (workspace: WorkspaceRecord, project: DrawerProject) => {
    const name = workspaceLabel(workspace, project);
    const close = (removeBranch: boolean) =>
      void props
        .onCloseWorkspace(workspace.id, removeBranch)
        .catch((error) => Alert.alert(t("workspace.close.failed", { name }), errorText(error, t)));
    Alert.alert(t("workspace.close.title", { name }), t("workspace.close.message"), [
      { text: t("workspace.close.removeBranch"), style: "destructive", onPress: () => close(true) },
      { text: t("workspace.close.keepBranch"), onPress: () => close(false) },
      { text: t("common.actions.cancel"), style: "cancel" },
    ]);
  };
  const openScreen = (path: "/settings" | "/tasks" | "/automations") => {
    onClose();
    router.push(path);
  };

  return (
    <Modal visible={isMounted} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrimShade, scrimStyle]} />
        <Animated.View
          style={[
            panelStyle,
            {
              width: panelWidth,
              backgroundColor: tokens.colors.backgroundApp,
              paddingTop: insets.top + 8,
              paddingBottom: insets.bottom + 8,
            },
          ]}
        >
          <Pressable style={styles.computer} onPress={props.onChangeComputer} accessibilityRole="button">
            <ComputerIcon />
            <Text style={[styles.computerName, { color: tokens.colors.textPrimary }]}>
              {t("nodes.computer", { id: shortNodeId(nodeId) })}
            </Text>
            <Text style={[styles.computerAction, { color: tokens.colors.textSecondary }]}>
              {t("workspace.changeComputer")}
            </Text>
          </Pressable>
          <ScrollView contentContainerStyle={styles.list}>
            {waiting.length > 0 ? (
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: tokens.colors.tag.amber }]}>
                  {t("workspace.waiting", { count: waiting.length })}
                </Text>
                {waiting.map((session) => {
                  const entry = workspaces.get(session.workspaceId);
                  return (
                    <Pressable
                      key={session.key}
                      style={[styles.waitingRow, { backgroundColor: tokens.colors.actionHover }]}
                      onPress={() => props.onOpenSession(session)}
                      accessibilityRole="button"
                    >
                      <SessionIcon kind={session.kind} status={session.status} />
                      <View style={styles.waitingText}>
                        <Text style={[styles.waitingTitle, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
                          {sessionTitle(session, t)} · {kindLabel(session.kind, t)}
                        </Text>
                        <Text
                          style={[styles.waitingWorkspace, { color: tokens.colors.textSecondary }]}
                          numberOfLines={1}
                        >
                          {entry ? workspaceLabel(entry.workspace, entry.project) : t("workspace.unknown")}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            {projects.map((project) => (
              <View key={project.projectId} style={styles.section}>
                {project.isFolder ? null : (
                  <View style={styles.projectRow}>
                    <ProjectIcon icon={project.icon} color={project.color} size="sm" />
                    <Text style={projectName} numberOfLines={1}>
                      {project.name}
                    </Text>
                  </View>
                )}
                {project.workspaces.map((workspace) => (
                  <DrawerWorkspaceRow
                    key={workspace.id}
                    nodeId={nodeId}
                    workspace={workspace}
                    project={project}
                    onLongPress={workspace.kind === "primary" ? undefined : () => askToClose(workspace, project)}
                    sessions={sessionsOf(workspace.id)}
                    isCurrent={workspace.id === currentWorkspaceId}
                    onPress={props.onOpenWorkspace}
                  />
                ))}
              </View>
            ))}
            {projects.length === 0 ? (
              <Text style={[styles.empty, { color: tokens.colors.textSecondary }]}>{t("workspace.empty")}</Text>
            ) : null}
          </ScrollView>
          <View style={styles.footer}>
            <Pressable
              style={[styles.newWorkspace, { borderColor: tokens.colors.borderDefault }]}
              onPress={props.onNewWorkspace}
              accessibilityRole="button"
            >
              <Icon icon={Plus} size="sm" />
              <Text style={[styles.newWorkspaceText, { color: tokens.colors.textPrimary }]}>
                {t("workspace.create.title")}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.settings, { borderColor: tokens.colors.borderDefault }]}
              onPress={() => openScreen("/tasks")}
              accessibilityRole="button"
              accessibilityLabel={t("tasks.title")}
            >
              <Icon icon={ListTodo} />
            </Pressable>
            <Pressable
              style={[styles.settings, { borderColor: tokens.colors.borderDefault }]}
              onPress={() => openScreen("/automations")}
              accessibilityRole="button"
              accessibilityLabel={t("automations.title")}
            >
              <Icon icon={Workflow} />
            </Pressable>
            <Pressable
              style={[styles.settings, { borderColor: tokens.colors.borderDefault }]}
              onPress={() => openScreen("/settings")}
              accessibilityRole="button"
              accessibilityLabel={t("settings.title")}
            >
              <Icon icon={Settings} />
            </Pressable>
          </View>
        </Animated.View>
        <Pressable
          style={styles.scrim}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t("common.actions.close")}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  footer: { flexDirection: "row", gap: 8, marginHorizontal: 12 },
  newWorkspace: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  newWorkspaceText: { fontSize: 15, fontWeight: "600" },
  settings: { width: 44, height: 44, borderWidth: 1, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  overlay: { flex: 1, flexDirection: "row" },
  scrimShade: { backgroundColor: "rgba(19, 35, 34, 0.35)" },
  scrim: { flex: 1 },
  computer: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 16 },
  computerName: { flex: 1, fontSize: 17, fontWeight: "700" },
  computerAction: { fontSize: 14 },
  list: { paddingHorizontal: 8, paddingBottom: 12, gap: 16 },
  section: { gap: 2 },
  projectRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingBottom: 4 },
  sectionTitle: { paddingHorizontal: 8, paddingBottom: 4, fontSize: 12, fontWeight: "600" },
  projectName: { flexShrink: 1, fontSize: 12, fontWeight: "600" },
  waitingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
    minHeight: 44,
    borderRadius: 8,
  },
  waitingText: { flex: 1, minWidth: 0, gap: 1 },
  waitingTitle: { fontSize: 14, fontWeight: "600" },
  waitingWorkspace: { fontSize: 12 },
  empty: { paddingHorizontal: 8, fontSize: 14 },
});
