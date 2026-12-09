import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MONO_FONT } from "@/markdown/markdownStyles";
import type { WorkspaceSheet } from "@/state/workspaceStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import ChangeTotalsText from "@/views/workspace/ChangeTotalsText";
import MenuIcon from "@/views/workspace/MenuIcon";
import { workspaceLabel } from "@/workspaces/drawerSections";
import { useWorkspaceChanges } from "@/workspaces/useWorkspaceChanges";

type Props = {
  nodeId: string;
  workspace: WorkspaceRecord | null;
  projectName: string;
  /** A session in any workspace waits for the user: the drawer button shows a dot. */
  hasWaiting: boolean;
  onOpenDrawer: () => void;
  onShowSheet: (sheet: WorkspaceSheet) => void;
};

/** The workspace's top row: drawer button, name and project, its changes and branch. */
export default function WorkspaceHeader({ nodeId, workspace, projectName, hasWaiting, ...actions }: Props) {
  const tokens = useThemeTokens();
  return (
    <View style={styles.row}>
      <Pressable
        onPress={actions.onOpenDrawer}
        style={styles.drawerButton}
        accessibilityRole="button"
        accessibilityLabel={hasWaiting ? "Workspaces, sessions are waiting for you" : "Workspaces"}
      >
        <MenuIcon color={tokens.colors.textPrimary} />
        {hasWaiting ? (
          <View
            style={[
              styles.waitingDot,
              { backgroundColor: tokens.colors.tag.amber, borderColor: tokens.colors.backgroundApp },
            ]}
          />
        ) : null}
      </Pressable>
      <View style={styles.titles}>
        <Text style={[styles.name, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
          {workspace ? workspaceLabel(workspace) : "No workspace"}
        </Text>
        {projectName ? (
          <Text style={[styles.project, { color: tokens.colors.textSecondary }]} numberOfLines={1}>
            {projectName}
          </Text>
        ) : null}
      </View>
      {workspace ? <WorkspaceBadges nodeId={nodeId} workspace={workspace} onShowSheet={actions.onShowSheet} /> : null}
    </View>
  );
}

type BadgesProps = { nodeId: string; workspace: WorkspaceRecord; onShowSheet: (sheet: WorkspaceSheet) => void };

/** The changes chip and the branch; each opens its sheet. */
function WorkspaceBadges({ nodeId, workspace, onShowSheet }: BadgesProps) {
  const tokens = useThemeTokens();
  const { additions, deletions } = useWorkspaceChanges(nodeId, workspace);
  const chipStyle = { borderColor: tokens.colors.borderDefault, backgroundColor: tokens.colors.backgroundSurface };
  const branch = workspace.branch?.trim();
  return (
    <>
      {additions > 0 || deletions > 0 ? (
        <Pressable
          onPress={() => onShowSheet("changes")}
          style={[styles.chip, chipStyle]}
          accessibilityRole="button"
          accessibilityLabel={`Changes, ${additions} added, ${deletions} deleted`}
        >
          <ChangeTotalsText additions={additions} deletions={deletions} />
        </Pressable>
      ) : null}
      {branch && workspace.kind !== "primary" ? (
        <Pressable
          onPress={() => onShowSheet("branch")}
          style={[styles.chip, styles.branch, chipStyle]}
          accessibilityRole="button"
          accessibilityLabel={`Branch ${branch} and pull request`}
        >
          <Text style={[styles.branchText, { color: tokens.colors.textSecondary }]} numberOfLines={1}>
            {branch}
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  drawerButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  waitingDot: { position: "absolute", top: 10, right: 8, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  titles: { flex: 1, minWidth: 0, gap: 1 },
  name: { fontSize: 17, fontWeight: "600" },
  project: { fontSize: 12 },
  chip: { height: 30, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, justifyContent: "center" },
  branch: { maxWidth: 110 },
  branchText: { fontFamily: MONO_FONT, fontSize: 11 },
});
