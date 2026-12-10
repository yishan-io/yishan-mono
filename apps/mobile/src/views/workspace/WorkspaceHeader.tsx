import type { WorkspaceRecord } from "@yishan-io/core/daemon/generated";
import { GitBranch, PanelLeft } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { MONO_FONT } from "@/markdown/markdownStyles";
import type { WorkspaceSheet } from "@/state/workspaceStore";
import { useThemeTokens } from "@/theme/useThemeTokens";
import BadgedIcon from "@/views/icon/BadgedIcon";
import Icon from "@/views/icon/Icon";
import ChangeTotalsText from "@/views/workspace/ChangeTotalsText";
import { type DrawerProject, workspaceLabel } from "@/workspaces/drawerSections";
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

/** The workspace's top row: drawer button, name and project (a folder goes by its project alone), changes and branch. */
export default function WorkspaceHeader({ nodeId, workspace, project, hasWaiting, ...actions }: Props) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const projectName = project && !project.isFolder ? project.name : "";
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
      <View style={styles.titles}>
        <Text style={[styles.name, { color: tokens.colors.textPrimary }]} numberOfLines={1}>
          {workspace && project ? workspaceLabel(workspace, project) : t("workspace.none")}
        </Text>
        {projectName ? (
          <Text style={[styles.project, { color: tokens.colors.textSecondary }]} numberOfLines={1}>
            {projectName}
          </Text>
        ) : null}
      </View>
      {workspace && project ? (
        <WorkspaceBadges
          nodeId={nodeId}
          workspace={workspace}
          hasBranch={!project.isFolder}
          onShowSheet={actions.onShowSheet}
        />
      ) : null}
    </View>
  );
}

type BadgesProps = {
  nodeId: string;
  workspace: WorkspaceRecord;
  /** A git project's workspace; a folder has no branch. */
  hasBranch: boolean;
  onShowSheet: (sheet: WorkspaceSheet) => void;
};

/**
 * The changes chip and the branch; each opens its sheet.
 */
function WorkspaceBadges({ nodeId, workspace, hasBranch, onShowSheet }: BadgesProps) {
  const tokens = useThemeTokens();
  const { t } = useTranslation();
  const { additions, deletions } = useWorkspaceChanges(nodeId, workspace);
  const chipStyle = { borderColor: tokens.colors.borderDefault, backgroundColor: tokens.colors.backgroundSurface };
  const branch = workspace.branch?.trim();
  // The project's own checkout records no branch; it is titled by its name and shows the branch icon alone.
  const isPrimary = workspace.kind === "primary";
  return (
    <>
      {additions > 0 || deletions > 0 ? (
        <Pressable
          onPress={() => onShowSheet("changes")}
          style={[styles.chip, chipStyle]}
          accessibilityRole="button"
          accessibilityLabel={t("workspace.changesLabel", { additions, deletions })}
        >
          <ChangeTotalsText additions={additions} deletions={deletions} />
        </Pressable>
      ) : null}
      {hasBranch && (branch || isPrimary) ? (
        <Pressable
          onPress={() => onShowSheet("branch")}
          style={[styles.chip, styles.branch, chipStyle]}
          accessibilityRole="button"
          accessibilityLabel={t("workspace.branchLabel", { branch: branch || workspace.name })}
        >
          {isPrimary ? (
            <Icon icon={GitBranch} size="sm" />
          ) : (
            <Text style={[styles.branchText, { color: tokens.colors.textSecondary }]} numberOfLines={1}>
              {branch}
            </Text>
          )}
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  drawerButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  titles: { flex: 1, minWidth: 0, gap: 1 },
  name: { fontSize: 17, fontWeight: "600" },
  project: { fontSize: 12 },
  chip: { height: 30, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, justifyContent: "center" },
  branch: { maxWidth: 110 },
  branchText: { fontFamily: MONO_FONT, fontSize: 11 },
});
