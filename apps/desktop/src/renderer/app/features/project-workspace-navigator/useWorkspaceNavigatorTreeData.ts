import { resolveWorkspaceNotificationTone } from "@renderer/app/selectors";

import {
  filterVisibleProjects,
  supportsGitFeatures,
  useProjects,
  useVisibleProjectIds,
} from "@renderer/domains/project";

import { chatStore } from "@renderer/domains/agent";
import { gitProjectionStore } from "@renderer/domains/git";
import type { WorkspaceItem } from "@renderer/domains/workspace";
import { orderNavigatorWorkspaces, useWorkspaces } from "@renderer/domains/workspace";
import { resolveWorkspaceListDisplayName } from "@renderer/domains/workspace";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { useMemo } from "react";
import type { WorkspaceTreeWorkspace } from "./workspace-tree";
import type { WorkspaceTreeProject } from "./workspace-tree/types";

type TreeProject = WorkspaceTreeProject;

export type ProjectListTreeDataResult = {
  filteredProjects: Array<{
    id: string;
    name: string;
    icon?: string | null;
    color?: string | null;
    localPath?: string | null;
    path?: string | null;
    worktreePath?: string | null;
  }>;
  treeProjects: TreeProject[];
  treeWorkspaces: WorkspaceTreeWorkspace[];
  expandedTreeItems: string[];
  displayWorkspaceIdByProjectId: Record<string, string>;
  workspaceByProjectId: Record<string, WorkspaceItem[]>;
};

/**
 * Derives the tree data structures (projects, workspaces, expanded items)
 * consumed by the WorkspaceTree component. All derivations are memoized.
 */
export function useWorkspaceNavigatorTreeData(input: { foldedProjectIds: string[] }): ProjectListTreeDataResult {
  const { foldedProjectIds } = input;

  const projects = useProjects();
  const workspaces = useWorkspaces() ?? [];
  const displayProjectIds = useVisibleProjectIds() ?? [];
  const gitChangeTotalsByWorkspaceId = gitProjectionStore((state) => state.gitChangeTotalsByWorkspaceId);
  const workspaceAgentStatusByWorkspaceId = chatStore((state) => state.workspaceAgentStatusByWorkspaceId);
  const workspaceUnreadToneByWorkspaceId = chatStore((state) => state.workspaceUnreadToneByWorkspaceId);

  const workspaceByProjectId = workspaces.reduce<Record<string, (typeof workspaces)[number][]>>((acc, workspace) => {
    const existing = acc[workspace.repoId];
    if (existing) {
      existing.push(workspace);
    } else {
      acc[workspace.repoId] = [workspace];
    }
    return acc;
  }, {});

  // Projects and workspaces arrive in the daemon's stored order.
  const filteredProjects = useMemo(
    () => filterVisibleProjects(projects, displayProjectIds),
    [displayProjectIds, projects],
  );

  const treeProjects = filteredProjects.map((project) => ({
    id: project.id,
    name: project.name,
    icon: project.icon,
    color: project.color,
    supportsGitFeatures: supportsGitFeatures(project.sourceType),
  }));

  const treeWorkspaces: WorkspaceTreeWorkspace[] = useMemo(
    () =>
      orderNavigatorWorkspaces(filteredProjects, workspaces).map(
        ({ workspace, projectId, localDisplayWorkspaceId }) => {
          const nodeId = workspace.nodeId?.trim() || "unknown";
          if (projectId === LOCAL_FOLDER_PROJECT_ID) {
            // Folder rows render under the dedicated "Local Folders" group (useVisibleWorkspaceTree).
            return {
              id: workspace.id,
              name: resolveWorkspaceListDisplayName(workspace, ""),
              projectId,
              nodeId,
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
            nodeId,
            kind: workspace.kind === "local" || localDisplayWorkspaceId === workspace.id ? "local" : "managed",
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

  const expandedTreeItems = useMemo(() => {
    const items: string[] = [];
    const foldedSet = new Set(foldedProjectIds);

    // The synthetic "Local Folders" group is expanded by default and folds via
    // the sentinel project id in foldedProjectIds.
    if (!foldedSet.has(LOCAL_FOLDER_PROJECT_ID)) {
      items.push(`project:${LOCAL_FOLDER_PROJECT_ID}`);
    }

    for (const project of filteredProjects) {
      if (!foldedSet.has(project.id)) {
        items.push(`project:${project.id}`);
      }
    }
    return items;
  }, [filteredProjects, foldedProjectIds]);

  const displayWorkspaceIdByProjectId = useMemo(() => {
    const displayWorkspaceIdByProjectIdMap: Record<string, string> = {};

    for (const project of projects) {
      const projectWorkspaces = workspaceByProjectId[project.id] ?? [];
      const preferredProjectPath =
        project.localPath?.trim() || project.path?.trim() || project.worktreePath?.trim() || "";
      if (!preferredProjectPath) {
        continue;
      }

      const primaryWorkspace = projectWorkspaces.find(
        (workspace) => workspace.kind !== "local" && workspace.worktreePath?.trim() === preferredProjectPath,
      );
      if (primaryWorkspace) {
        displayWorkspaceIdByProjectIdMap[project.id] = primaryWorkspace.id;
      }
    }

    return displayWorkspaceIdByProjectIdMap;
  }, [projects, workspaceByProjectId]);

  return {
    filteredProjects,
    treeProjects,
    treeWorkspaces,
    expandedTreeItems,
    displayWorkspaceIdByProjectId,
    workspaceByProjectId,
  };
}
