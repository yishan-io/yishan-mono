import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { getVisibleProjects } from "../../queries/projectLookups";
import { getWorkspaces } from "../../queries/workspaceLookups";

/**
 * The navigator's workspace rows, in its order: the visible projects in the
 * daemon's order, each project's workspaces grouped by node (keeping the
 * daemon's order within a node), then the local folders.
 */
export function orderNavigatorWorkspaces(
  visibleProjects: readonly Pick<ProjectWithWorkspaces, "id">[],
  workspaces: readonly WorkspaceRecord[],
): WorkspaceRecord[] {
  const workspacesByProjectId = new Map<string, WorkspaceRecord[]>();
  for (const workspace of workspaces) {
    const list = workspacesByProjectId.get(workspace.projectId);
    if (list) list.push(workspace);
    else workspacesByProjectId.set(workspace.projectId, [workspace]);
  }

  const ordered = visibleProjects.flatMap((project) => {
    const projectWorkspaces = workspacesByProjectId.get(project.id) ?? [];
    return projectWorkspaces.sort((a, b) => {
      const left = nodeOf(a);
      const right = nodeOf(b);
      return left === right ? 0 : left < right ? -1 : 1;
    });
  });
  return [...ordered, ...workspaces.filter((workspace) => workspace.kind === "folder")];
}

const nodeOf = (workspace: WorkspaceRecord) => workspace.nodeId || "unknown";

/** The ids of the workspaces in the navigator, in its order (for next/previous and close selection). */
export function getNavigatorWorkspaceIds(): string[] {
  return orderNavigatorWorkspaces(getVisibleProjects(), getWorkspaces()).map((workspace) => workspace.id);
}
