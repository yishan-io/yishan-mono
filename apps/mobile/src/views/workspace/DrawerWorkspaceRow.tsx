import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MONO_FONT } from "@/markdown/markdownStyles";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ChangeTotalsText from "@/views/workspace/ChangeTotalsText";
import WorkspaceRowIcon from "@/views/workspace/WorkspaceRowIcon";
import { statusLabel } from "@/views/workspace/sessionStatus";
import { type DrawerProject, workspaceLabel } from "@/workspaces/drawerSections";
import { useWorkspaceChanges } from "@/workspaces/useWorkspaceChanges";
import { type WorkspaceSession, workspaceStatus } from "@/workspaces/workspaceSessions";

type Props = {
  nodeId: string;
  workspace: WorkspaceRecord;
  project: DrawerProject;
  sessions: WorkspaceSession[];
  isCurrent: boolean;
  onPress: (workspaceId: string) => void;
  /** Asks to close the workspace; left out for one that cannot be closed. */
  onLongPress?: () => void;
};

/** One workspace in the drawer, or a folder project with its one workspace: agents' status, name, tabs and changes. */
export default function DrawerWorkspaceRow(props: Props) {
  const { nodeId, workspace, project, sessions, isCurrent, onPress, onLongPress } = props;
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const { additions, deletions } = useWorkspaceChanges(nodeId, workspace);
  const status = workspaceStatus(sessions);
  const isBranchName = workspace.kind === "primary" && !project.isFolder;
  const details = [
    sessions.length > 0 ? t("sessions.tabs", { count: sessions.length }) : null,
    status !== "idle" ? statusLabel(status, t) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Pressable
      style={[styles.row, isCurrent ? { backgroundColor: tokens.colors.actionSelected } : null]}
      onPress={() => onPress(workspace.id)}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityState={{ selected: isCurrent }}
    >
      <WorkspaceRowIcon workspace={workspace} project={project} status={status} />
      <View style={styles.text}>
        <Text
          style={[isBranchName ? styles.primaryName : styles.name, { color: tokens.colors.textPrimary }]}
          numberOfLines={1}
        >
          {workspaceLabel(workspace, project)}
        </Text>
        {details ? (
          <Text style={[styles.details, { color: tokens.colors.textSecondary }]} numberOfLines={1}>
            {details}
          </Text>
        ) : null}
      </View>
      <ChangeTotalsText additions={additions} deletions={deletions} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
    minHeight: 44,
    borderRadius: 8,
  },
  text: { flex: 1, minWidth: 0, gap: 1 },
  name: { fontSize: 14, fontWeight: "600" },
  primaryName: { fontSize: 13, fontFamily: MONO_FONT },
  details: { fontSize: 12 },
});
