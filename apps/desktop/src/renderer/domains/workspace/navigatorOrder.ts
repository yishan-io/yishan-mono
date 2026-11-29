import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import type { WorkspaceItem } from "./workspaceTypes";

type NavigatorProject = {
  id: string;
  localPath?: string | null;
  path?: string | null;
  worktreePath?: string | null;
};

/** One workspace row of the navigator. */
export type NavigatorWorkspaceEntry = {
  workspace: WorkspaceItem;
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
  workspaces: readonly WorkspaceItem[],
): NavigatorWorkspaceEntry[] {
  const workspacesByProjectId = new Map<string, WorkspaceItem[]>();
  for (const workspace of workspaces) {
    const list = workspacesByProjectId.get(workspace.repoId);
    if (list) list.push(workspace);
    else workspacesByProjectId.set(workspace.repoId, [workspace]);
  }

  const entries: NavigatorWorkspaceEntry[] = [];
  for (const project of visibleProjects) {
    const projectWorkspaces = workspacesByProjectId.get(project.id) ?? [];
    const projectPath = project.localPath?.trim() || project.path?.trim() || project.worktreePath?.trim() || "";
    const localDisplayWorkspaceId = projectPath
      ? (projectWorkspaces.find(
          (workspace) => workspace.kind !== "local" && workspace.worktreePath?.trim() === projectPath,
        )?.id ?? "")
      : "";
    const shown = localDisplayWorkspaceId
      ? projectWorkspaces.filter((workspace) => workspace.kind !== "local")
      : projectWorkspaces;
    const byNode = [...shown].sort((a, b) => {
      const left = nodeOf(a);
      const right = nodeOf(b);
      return left === right ? 0 : left < right ? -1 : 1;
    });
    for (const workspace of byNode) entries.push({ workspace, projectId: project.id, localDisplayWorkspaceId });
  }

  for (const workspace of workspaces) {
    if (workspace.projectId === LOCAL_FOLDER_PROJECT_ID || workspace.kind === "folder") {
      entries.push({ workspace, projectId: LOCAL_FOLDER_PROJECT_ID, localDisplayWorkspaceId: "" });
    }
  }
  return entries;
}

const nodeOf = (workspace: WorkspaceItem) => workspace.nodeId?.trim() || "unknown";
