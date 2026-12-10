import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { FileDiff, GitBranch, GitPullRequest, PanelLeft } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MONO_FONT } from "@/markdown/markdownStyles";
import type { WorkspaceSheet } from "@/state/workspaceStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import BadgedIcon from "@/views/icon/BadgedIcon";
import Icon from "@/views/icon/Icon";
import ChangeTotalsText from "@/views/workspace/ChangeTotalsText";
import { type DrawerProject, workspaceLabel } from "@/workspaces/drawerSections";
import { useWorkspaceBranch } from "@/workspaces/useWorkspaceBranch";
import { useWorkspaceChanges } from "@/workspaces/useWorkspaceChanges";

type Props = {
  nodeId: string;
  workspace: WorkspaceRecord | null;
  project: DrawerProject | null;
  /** A session in any workspace waits for the user: the drawer button shows a dot. */
  hasWaiting: boolean;
  onOpenDrawer: () => void;
  onShowSheet: (sheet: WorkspaceSheet) => void;
};

/** The workspace's top row: drawer button, name over its branch, and the button to its changes and branch. */
export default function WorkspaceHeader({ nodeId, workspace, project, hasWaiting, ...actions }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <Pressable
        onPress={actions.onOpenDrawer}
        style={styles.drawerButton}
        accessibilityRole="button"
        accessibilityLabel={hasWaiting ? t("workspace.openWaiting") : t("workspace.open")}
      >
        <BadgedIcon badgeColor={hasWaiting ? tokens.colors.tag.amber : undefined}>
          <Icon icon={PanelLeft} size="lg" />
        </BadgedIcon>
      </Pressable>
      {workspace && project ? (
        <WorkspaceTitle nodeId={nodeId} workspace={workspace} project={project} onShowSheet={actions.onShowSheet} />
      ) : (
        <Text style={[styles.titles, styles.name, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
          {t("workspace.none")}
        </Text>
      )}
    </View>
  );
}

type TitleProps = {
  nodeId: string;
  workspace: WorkspaceRecord;
  project: DrawerProject;
  onShowSheet: (sheet: WorkspaceSheet) => void;
};

/**
 * The workspace's name with its branch below, and one button for its changes and pull request: a diff icon with the
 * change totals, opening the changes, when there are some, else the pull request icon, opening the branch and its
 * pull request. A folder has neither.
 */
function WorkspaceTitle({ nodeId, workspace, project, onShowSheet }: TitleProps) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const { additions, deletions } = useWorkspaceChanges(nodeId, workspace);
  const branch = useWorkspaceBranch(nodeId, workspace);
  const name = workspaceLabel(workspace, project);
  const hasChanges = additions > 0 || deletions > 0;
  return (
    <>
      <View style={styles.titles}>
        <Text style={[styles.name, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
          {name}
        </Text>
        {branch && branch !== name ? (
          <View style={styles.branchRow}>
            <Icon icon={GitBranch} size="sm" color={tokens.colors.textSecondary} />
            <Text style={[styles.branch, { color: tokens.colors.textSecondary }]} numberOfLines={1}>
              {branch}
            </Text>
          </View>
        ) : null}
      </View>
      {project.isFolder ? null : (
        <Pressable
          onPress={() => onShowSheet(hasChanges ? "changes" : "branch")}
          style={[
            styles.chip,
            { borderColor: tokens.colors.borderDefault, backgroundColor: tokens.colors.backgroundSurface },
          ]}
          accessibilityRole="button"
          accessibilityLabel={
            hasChanges
              ? t("workspace.changesLabel", { additions, deletions })
              : t("workspace.branchLabel", { branch: branch || name })
          }
        >
          <Icon icon={hasChanges ? FileDiff : GitPullRequest} size="sm" />
          {hasChanges ? <ChangeTotalsText additions={additions} deletions={deletions} /> : null}
        </Pressable>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  drawerButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  titles: { flex: 1, minWidth: 0, gap: 1 },
  name: { fontSize: 17, fontWeight: "600" },
  branchRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  branch: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 12 },
  chip: {
    height: 30,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
});
