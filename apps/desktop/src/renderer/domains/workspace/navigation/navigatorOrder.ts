import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { isFolderWorkspace } from "../project/localFolder";
import { projectPath } from "../project/projectRules";
import { getVisibleProjects } from "../queries/projectLookups";
import { getWorkspaces } from "../queries/workspaceLookups";

type NavigatorProject = Pick<ProjectWithWorkspaces, "id" | "workspaces">;

/** One workspace row of the navigator. */
export type NavigatorWorkspaceEntry = {
  workspace: WorkspaceRecord;
  /** The project the row shows under; LOCAL_FOLDER_PROJECT_ID for a folder. */
  projectId: string;
  /** The project's workspace shown as its local checkout, or "" when none. */
  localDisplayWorkspaceId: string;
};

/**
 * The navigator's workspace rows, in its order: the visible projects in the
 * daemon's order, each project's workspaces grouped by node (keeping the
 * daemon's order within a node), then the local folders. When a managed
 * workspace sits at the project's own path it is shown as the local checkout
 * and the "local" workspace row is left out.
 */
export function orderNavigatorWorkspaces(
  visibleProjects: readonly NavigatorProject[],
  workspaces: readonly WorkspaceRecord[],
): NavigatorWorkspaceEntry[] {
  const workspacesByProjectId = new Map<string, WorkspaceRecord[]>();
  for (const workspace of workspaces) {
    const list = workspacesByProjectId.get(workspace.projectId);
    if (list) list.push(workspace);
    else workspacesByProjectId.set(workspace.projectId, [workspace]);
  }

  const entries: NavigatorWorkspaceEntry[] = [];
  for (const project of visibleProjects) {
    const projectWorkspaces = workspacesByProjectId.get(project.id) ?? [];
    const checkoutPath = projectPath(project);
    const localDisplayWorkspaceId = checkoutPath
      ? (projectWorkspaces.find((workspace) => workspace.kind !== "primary" && workspace.localPath === checkoutPath)
          ?.id ?? "")
      : "";
    const shown = localDisplayWorkspaceId
      ? projectWorkspaces.filter((workspace) => workspace.kind !== "primary")
      : projectWorkspaces;
    const byNode = [...shown].sort((a, b) => {
      const left = nodeOf(a);
      const right = nodeOf(b);
      return left === right ? 0 : left < right ? -1 : 1;
    });
    for (const workspace of byNode) entries.push({ workspace, projectId: project.id, localDisplayWorkspaceId });
  }

  for (const workspace of workspaces) {
    if (isFolderWorkspace(workspace)) {
      entries.push({ workspace, projectId: LOCAL_FOLDER_PROJECT_ID, localDisplayWorkspaceId: "" });
    }
  }
  return entries;
}

const nodeOf = (workspace: WorkspaceRecord) => workspace.nodeId || "unknown";

/** The ids of the workspaces in the navigator, in its order (for next/previous and close selection). */
export function getNavigatorWorkspaceIds(): string[] {
  return orderNavigatorWorkspaces(getVisibleProjects(), getWorkspaces()).map((entry) => entry.workspace.id);
}
