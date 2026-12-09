import { useMemo } from "react";
import { isGitProject, projectPrimaryWorkspace, useVisibleProjects } from "../../../queries/projectLookups";
import { useWorkspaces } from "../../../queries/workspaceLookups";
import { workspaceStore } from "../../../state/workspaceStore";
import { workspaceTone } from "../../../state/workspaceStore";
import { orderNavigatorWorkspaces } from "../navigatorOrder";
import { buildTreeRows } from "./buildTreeRows";
import type { TreeRow, TreeWorkspace } from "./types";

/** Derives the navigator's visible rows from the projects, workspaces and their live state. */
export function useTreeRows(foldedProjectIds: string[]): TreeRow[] {
  // Projects and workspaces arrive in the daemon's stored order.
  const projects = useVisibleProjects();
  const workspaces = useWorkspaces() ?? [];
  const agentStatusByWorkspaceId = workspaceStore((state) => state.agentStatusByWorkspaceId);
  const unreadToneByWorkspaceId = workspaceStore((state) => state.unreadToneByWorkspaceId);

  const treeWorkspaces: TreeWorkspace[] = useMemo(
    () =>
      orderNavigatorWorkspaces(projects, workspaces).map((workspace) => {
        const runtimeStatus = agentStatusByWorkspaceId[workspace.id] ?? "idle";
        return {
          id: workspace.id,
          name: workspace.name,
          projectId: workspace.projectId,
          kind: workspace.kind === "primary" ? "local" : "managed",
          runtimeStatus,
          notificationTone: workspaceTone(runtimeStatus, unreadToneByWorkspaceId[workspace.id]),
          isCreating: workspace.status === "provisioning",
          lifecycleState: workspace.state,
          health: workspace.health,
        };
      }),
    [projects, agentStatusByWorkspaceId, unreadToneByWorkspaceId, workspaces],
  );

  return useMemo(
    () =>
      buildTreeRows({
        projects: projects.map((project) => {
          const primaryId = isGitProject(project) ? undefined : projectPrimaryWorkspace(project)?.id;
          return {
            id: project.id,
            name: project.name,
            icon: project.icon,
            color: project.color,
            folderWorkspace: primaryId ? treeWorkspaces.find((workspace) => workspace.id === primaryId) : undefined,
          };
        }),
        workspaces: treeWorkspaces,
        foldedProjectIds,
      }),
    [projects, foldedProjectIds, treeWorkspaces],
  );
}
