/**
 * Pure snapshot selection (app-owned: it joins project and workspace data
 * with the Workbench navigation selection).
 */
import type { WorkspaceProjectRecord } from "@renderer/domains/project";
import type { WorkspaceItem } from "@renderer/domains/workspace";

function resolveWorkspaceProjectId(workspace: Pick<WorkspaceItem, "projectId" | "repoId">): string {
  return workspace.projectId ?? workspace.repoId;
}

/**
 * Keeps the previous selection when its workspace or project is still shown,
 * otherwise falls back to the first shown project and its first workspace.
 */
export function resolveSnapshotSelection(input: {
  projects: WorkspaceProjectRecord[];
  workspaces: WorkspaceItem[];
  visibleProjectIds: string[];
  previousSelectedProjectId?: string;
  previousSelectedWorkspaceId?: string;
}): { selectedProjectId: string; selectedWorkspaceId: string } {
  const previousSelectedProjectId = input.previousSelectedProjectId ?? "";
  const previousSelectedWorkspaceId = input.previousSelectedWorkspaceId ?? "";
  const availableProjectIdSet = new Set(input.projects.map((project) => project.id));
  const displayedProjectIdSet = new Set(input.visibleProjectIds.filter((id) => availableProjectIdSet.has(id)));
  const fallbackSelectedWorkspace = input.workspaces.find((workspace) =>
    displayedProjectIdSet.has(resolveWorkspaceProjectId(workspace)),
  );
  const fallbackSelectedProjectId =
    (fallbackSelectedWorkspace ? resolveWorkspaceProjectId(fallbackSelectedWorkspace) : undefined) ??
    input.projects.find((project) => displayedProjectIdSet.has(project.id))?.id ??
    "";
  const preservedSelectedWorkspace = input.workspaces.find(
    (workspace) =>
      workspace.id === previousSelectedWorkspaceId && displayedProjectIdSet.has(resolveWorkspaceProjectId(workspace)),
  );
  const selectedProjectId = preservedSelectedWorkspace
    ? resolveWorkspaceProjectId(preservedSelectedWorkspace)
    : displayedProjectIdSet.has(previousSelectedProjectId)
      ? previousSelectedProjectId
      : fallbackSelectedProjectId;
  const selectedWorkspaceId =
    preservedSelectedWorkspace?.id ??
    input.workspaces.find((workspace) => resolveWorkspaceProjectId(workspace) === selectedProjectId)?.id ??
    "";
  return { selectedProjectId, selectedWorkspaceId };
}
