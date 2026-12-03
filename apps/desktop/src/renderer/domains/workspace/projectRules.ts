import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { isFolderWorkspace } from "./local-folder/localFolder";

/**
 * Single gate deciding whether a project supports git-backed features
 * (worktrees, changes/PR panels, commit/push, branch operations).
 *
 * Non-git projects have `sourceType === "unknown"`. A missing/`null`
 * sourceType is treated as git-capable so legacy records without the field
 * keep today's behavior.
 */
export function supportsGitFeatures(sourceType?: string | null): boolean {
  return sourceType !== "unknown";
}

/** Whether a workspace has git: a local folder and a workspace of a non-git project do not. */
export function isGitWorkspace(
  workspace: Parameters<typeof isFolderWorkspace>[0],
  project: { sourceType?: string | null } | undefined,
): boolean {
  return !isFolderWorkspace(workspace) && supportsGitFeatures(project?.sourceType);
}

/** Moves draggedId to just before or after targetId; unknown IDs leave the list unchanged. */
export function moveId(ids: string[], draggedId: string, targetId: string, position: "before" | "after"): string[] {
  if (draggedId === targetId || !ids.includes(draggedId) || !ids.includes(targetId)) return ids;
  const remaining = ids.filter((id) => id !== draggedId);
  const targetIndex = remaining.indexOf(targetId);
  remaining.splice(position === "after" ? targetIndex + 1 : targetIndex, 0, draggedId);
  return remaining;
}

/** The workspace a project's path and default branch come from: its primary one, else the first. */
export function projectPrimaryWorkspace(
  project: Pick<ProjectWithWorkspaces, "workspaces">,
): WorkspaceRecord | undefined {
  return project.workspaces.find((workspace) => workspace.kind === "primary") ?? project.workspaces[0];
}

/** The project's checkout path ("" when it has none, which is when the project is missing). */
export function projectPath(project: Pick<ProjectWithWorkspaces, "workspaces">): string {
  return projectPrimaryWorkspace(project)?.localPath ?? "";
}

/** The branch checked out in the project's primary workspace ("" when unknown). */
export function projectDefaultBranch(project: Pick<ProjectWithWorkspaces, "workspaces">): string {
  return projectPrimaryWorkspace(project)?.branch ?? "";
}
