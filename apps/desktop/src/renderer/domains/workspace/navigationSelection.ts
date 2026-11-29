/**
 * Which project and workspace stay selected after the lists change: the
 * previous selection when it is still shown, otherwise the first shown one.
 */
import type { WorkspaceProjectRecord } from "@renderer/domains/project";
import { isFolderWorkspace } from "./local-folder/localFolder";
import type { WorkspaceItem } from "./workspaceTypes";

function resolveWorkspaceProjectId(workspace: Pick<WorkspaceItem, "projectId" | "repoId">): string {
  return workspace.projectId ?? workspace.repoId;
}

/**
 * Keeps the previous selection when its workspace (or local folder) or
 * project is still shown, otherwise falls back to the first shown project and
 * its first workspace. A folder is kept but never chosen as the fallback.
 */
export function resolveNavigationSelection(input: {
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
      workspace.id === previousSelectedWorkspaceId &&
      (isFolderWorkspace(workspace) || displayedProjectIdSet.has(resolveWorkspaceProjectId(workspace))),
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
