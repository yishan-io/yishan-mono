import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MONO_FONT } from "@/markdown/markdownStyles";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ChangeTotalsText from "@/views/workspace/ChangeTotalsText";
import WorkspaceRowIcon from "@/views/workspace/WorkspaceRowIcon";
import { STATUS_LABELS } from "@/views/workspace/sessionStatus";
import { workspaceLabel } from "@/workspaces/drawerSections";
import { useWorkspaceChanges } from "@/workspaces/useWorkspaceChanges";
import { type WorkspaceSession, workspaceStatus } from "@/workspaces/workspaceSessions";

type Props = {
  nodeId: string;
  workspace: WorkspaceRecord;
  sessions: WorkspaceSession[];
  isCurrent: boolean;
  onPress: (workspaceId: string) => void;
};

/** One workspace in the drawer: its agents' status, name, tab count and changes. */
export default function DrawerWorkspaceRow({ nodeId, workspace, sessions, isCurrent, onPress }: Props) {
  const tokens = useThemeTokens();
  const { additions, deletions } = useWorkspaceChanges(nodeId, workspace);
  const status = workspaceStatus(sessions);
  const isPrimary = workspace.kind === "primary";
  const details = [
    sessions.length > 0 ? `${sessions.length} ${sessions.length === 1 ? "tab" : "tabs"}` : null,
    status !== "idle" ? STATUS_LABELS[status] : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Pressable
      style={[styles.row, isCurrent ? { backgroundColor: tokens.colors.actionSelected } : null]}
      onPress={() => onPress(workspace.id)}
      accessibilityRole="button"
      accessibilityState={{ selected: isCurrent }}
    >
      <WorkspaceRowIcon workspace={workspace} status={status} />
      <View style={styles.text}>
        <Text
          style={[isPrimary ? styles.primaryName : styles.name, { color: tokens.colors.textPrimary }]}
          numberOfLines={1}
        >
          {workspaceLabel(workspace)}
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
