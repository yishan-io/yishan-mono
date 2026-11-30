import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { isFolderWorkspace } from "./local-folder/localFolder";

/**
 * Workspace feature vocabulary. Workspaces are the daemon's WorkspaceRecord;
 * its kind is "primary" (the project's own checkout), "worktree" (a managed
 * worktree) or "folder" (a local folder without a project).
 */

export type WorkspaceGitChangeTotals = {
  additions: number;
  deletions: number;
};

/** The project id a workspace shows under: its project's, or the local-folder group's for a folder. */
export function resolveWorkspaceProjectId(workspace: { kind?: string; projectId?: string }): string {
  return isFolderWorkspace(workspace) ? LOCAL_FOLDER_PROJECT_ID : (workspace.projectId ?? "");
}

/** Resolves a project's local primary workspace, or an empty ID when it is not hydrated. */
export function resolveLocalWorkspaceIdForProject(workspaces: WorkspaceRecord[], projectId: string): string {
  return (
    workspaces.find((workspace) => workspace.kind === "primary" && resolveWorkspaceProjectId(workspace) === projectId)
      ?.id ?? ""
  );
}

/** Resolves the workspace to activate for a project (first workspace of the project, or ""). */
export function resolveWorkspaceIdForProject(workspaces: WorkspaceRecord[], projectId: string): string {
  return workspaces.find((workspace) => resolveWorkspaceProjectId(workspace) === projectId)?.id ?? "";
}
