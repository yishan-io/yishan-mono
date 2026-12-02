import { resolveWorkspaceNotificationTone } from "@renderer/app/selectors";

import {
  filterVisibleProjects,
  supportsGitFeatures,
  useProjects,
  useVisibleProjectIds,
} from "@renderer/domains/workspace";

import { chatStore } from "@renderer/domains/agent";
import { gitProjectionStore } from "@renderer/domains/git";
import { orderNavigatorWorkspaces, useWorkspaces } from "@renderer/domains/workspace";
import { resolveWorkspaceListDisplayName } from "@renderer/domains/workspace";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { buildTreeRows } from "./workspace-tree/treeRows";
import type { TreeRow, TreeWorkspace } from "./workspace-tree/types";

/** Derives the navigator's visible rows from the projects, workspaces and their live state. */
export function useTreeRows(foldedProjectIds: string[]): TreeRow[] {
  const { t } = useTranslation();
  const projects = useProjects();
  const workspaces = useWorkspaces() ?? [];
  const displayProjectIds = useVisibleProjectIds() ?? [];
  const gitChangeTotalsByWorkspaceId = gitProjectionStore((state) => state.gitChangeTotalsByWorkspaceId);
  const workspaceAgentStatusByWorkspaceId = chatStore((state) => state.workspaceAgentStatusByWorkspaceId);
  const workspaceUnreadToneByWorkspaceId = chatStore((state) => state.workspaceUnreadToneByWorkspaceId);

  // Projects and workspaces arrive in the daemon's stored order.
  const filteredProjects = useMemo(
    () => filterVisibleProjects(projects, displayProjectIds),
    [displayProjectIds, projects],
  );

  const treeWorkspaces: TreeWorkspace[] = useMemo(
    () =>
      orderNavigatorWorkspaces(filteredProjects, workspaces).map(
        ({ workspace, projectId, localDisplayWorkspaceId }) => {
          if (projectId === LOCAL_FOLDER_PROJECT_ID) {
            // Folder rows render under the dedicated "Local Folders" group (useVisibleWorkspaceTree).
            return {
              id: workspace.id,
              name: resolveWorkspaceListDisplayName(workspace, ""),
              projectId,
              isLocalFolder: true,
              lifecycleState: workspace.state,
              health: workspace.health,
            };
          }
          const runtimeStatus = workspaceAgentStatusByWorkspaceId[workspace.id] ?? "idle";
          return {
            id: workspace.id,
            name: resolveWorkspaceListDisplayName(workspace, localDisplayWorkspaceId),
            projectId,
            kind: workspace.kind === "primary" || localDisplayWorkspaceId === workspace.id ? "local" : "managed",
            additions: gitChangeTotalsByWorkspaceId[workspace.id]?.additions ?? 0,
            deletions: gitChangeTotalsByWorkspaceId[workspace.id]?.deletions ?? 0,
            runtimeStatus,
            notificationTone: resolveWorkspaceNotificationTone({
              runtimeStatus,
              unreadTone: workspaceUnreadToneByWorkspaceId[workspace.id],
            }),
            isCreating: workspace.status === "provisioning",
            lifecycleState: workspace.state,
            health: workspace.health,
          };
        },
      ),
    [
      filteredProjects,
      gitChangeTotalsByWorkspaceId,
      workspaceAgentStatusByWorkspaceId,
      workspaceUnreadToneByWorkspaceId,
      workspaces,
    ],
  );

  const localFoldersLabel = t("project.list.localFolders");
  return useMemo(
    () =>
      buildTreeRows({
        projects: filteredProjects.map((project) => ({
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
    [filteredProjects, foldedProjectIds, localFoldersLabel, treeWorkspaces],
  );
}
