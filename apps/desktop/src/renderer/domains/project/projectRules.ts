import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";

/**
 * Project domain pure rules.
 *
 * Deterministic rules about the Project concept, named by business meaning:
 * the git-capability gate and the visible-list filter. Random default
 * selection (icons/colors) lives in `state/projectStore` beside the
 * create-project transition.
 */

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

/** Convenience gate over a project record. */
export function isGitProject(project: { sourceType?: string | null } | null | undefined): boolean {
  return supportsGitFeatures(project?.sourceType);
}

/** Returns projects that are currently visible in UI order, based on `displayProjectIds`. */
export function filterVisibleProjects<T extends { id: string }>(projects: T[], displayProjectIds: string[]): T[] {
  return projects.filter((project) => displayProjectIds.includes(project.id));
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
  return projectPrimaryWorkspace(project)?.localPath?.trim() ?? "";
}

/** The branch checked out in the project's primary workspace ("" when unknown). */
export function projectDefaultBranch(project: Pick<ProjectWithWorkspaces, "workspaces">): string {
  return projectPrimaryWorkspace(project)?.branch ?? "";
}
