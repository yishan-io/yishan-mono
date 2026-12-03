import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { resolveWorkspaceListDisplayName } from "../../../display/workspaceDisplayNames";
import { workspaceTone } from "../../../display/workspaceTone";
import { orderNavigatorWorkspaces } from "../../../navigation/navigatorOrder";
import { supportsGitFeatures } from "../../../project/projectRules";
import { useVisibleProjects } from "../../../state/projectLookups";
import { useWorkspaces } from "../../../state/workspaceLookups";
import { workspaceStatusStore } from "../../../state/workspaceStatusStore";
import { buildTreeRows } from "./buildTreeRows";
import type { TreeRow, TreeWorkspace } from "./types";

/** Derives the navigator's visible rows from the projects, workspaces and their live state. */
export function useTreeRows(foldedProjectIds: string[]): TreeRow[] {
  const { t } = useTranslation();
  // Projects and workspaces arrive in the daemon's stored order.
  const projects = useVisibleProjects();
  const workspaces = useWorkspaces() ?? [];
  const changeTotalsByWorkspaceId = workspaceStatusStore((state) => state.changeTotalsByWorkspaceId);
  const agentStatusByWorkspaceId = workspaceStatusStore((state) => state.agentStatusByWorkspaceId);
  const unreadToneByWorkspaceId = workspaceStatusStore((state) => state.unreadToneByWorkspaceId);

  const treeWorkspaces: TreeWorkspace[] = useMemo(
    () =>
      orderNavigatorWorkspaces(projects, workspaces).map(({ workspace, projectId, localDisplayWorkspaceId }) => {
        if (projectId === LOCAL_FOLDER_PROJECT_ID) {
          // Folder rows render under the dedicated "Local Folders" group.
          return {
            id: workspace.id,
            name: resolveWorkspaceListDisplayName(workspace, ""),
            projectId,
            isLocalFolder: true,
            lifecycleState: workspace.state,
            health: workspace.health,
          };
        }
        const runtimeStatus = agentStatusByWorkspaceId[workspace.id] ?? "idle";
        return {
          id: workspace.id,
          name: resolveWorkspaceListDisplayName(workspace, localDisplayWorkspaceId),
          projectId,
          kind: workspace.kind === "primary" || localDisplayWorkspaceId === workspace.id ? "local" : "managed",
          additions: changeTotalsByWorkspaceId[workspace.id]?.additions ?? 0,
          deletions: changeTotalsByWorkspaceId[workspace.id]?.deletions ?? 0,
          runtimeStatus,
          notificationTone: workspaceTone(runtimeStatus, unreadToneByWorkspaceId[workspace.id]),
          isCreating: workspace.status === "provisioning",
          lifecycleState: workspace.state,
          health: workspace.health,
        };
      }),
    [projects, changeTotalsByWorkspaceId, agentStatusByWorkspaceId, unreadToneByWorkspaceId, workspaces],
  );

  const localFoldersLabel = t("project.list.localFolders");
  return useMemo(
    () =>
      buildTreeRows({
        projects: projects.map((project) => ({
          id: project.id,
          name: project.name,
          icon: project.icon,
          color: project.color,
          supportsGitFeatures: supportsGitFeatures(project.sourceType),
        })),
        workspaces: treeWorkspaces,
        foldedProjectIds,
        localFoldersLabel,
      }),
    [projects, foldedProjectIds, localFoldersLabel, treeWorkspaces],
  );
}
