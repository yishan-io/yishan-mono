import { chatStore } from "@renderer/domains/agent";
import { getProjects, getVisibleProjectIds } from "@renderer/domains/project";
import { rendererQueryClient } from "@renderer/queryClient";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { resolveNavigationSelection } from "../navigationSelection";
import { workspaceCreateProgressStore } from "../state/workspaceCreateProgressStore";
import { getWorkspaces, isWorkspaceListLoaded } from "../state/workspaceLookups";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";

/** Keeps the navigation selection on a project and workspace that are still shown. */
function reconcileNavigationSelection(projects: ProjectWithWorkspaces[], workspaces: WorkspaceRecord[]): void {
  const navigation = workspaceSelectionStore.getState();
  const selection = resolveNavigationSelection({
    projects,
    workspaces,
    visibleProjectIds: getVisibleProjectIds(),
    previousSelectedProjectId: navigation.activeProjectId,
    previousSelectedWorkspaceId: navigation.activeWorkspaceId,
  });
  if (selection.selectedProjectId !== navigation.activeProjectId) {
    navigation.setActiveProjectId(selection.selectedProjectId);
  }
  if (selection.selectedWorkspaceId !== navigation.activeWorkspaceId) {
    navigation.setActiveWorkspaceId(selection.selectedWorkspaceId);
  }
}

/**
 * Follows the loaded workspace list, whatever changed it (a refetch, a close,
 * a deletion, a daemon event): the navigation selection moves off projects
 * and workspaces that are no longer shown, the task counts of workspaces that
 * are gone are cleaned up, and the create progress of
 * workspaces that are now ready is cleared. Nothing runs until the list is
 * loaded, so tabs restored at start survive until the first load.
 */
export function startWorkspaceListSync(): () => void {
  // A list already loaded is the baseline; at app start nothing is loaded yet.
  let previous: WorkspaceRecord[] | undefined = isWorkspaceListLoaded() ? getWorkspaces() : undefined;
  let previousProjects: ProjectWithWorkspaces[] | undefined = previous ? getProjects() : undefined;
  return rendererQueryClient.getQueryCache().subscribe(() => {
    if (!isWorkspaceListLoaded()) return;
    const workspaces = getWorkspaces();
    const projects = getProjects();
    const workspacesChanged = workspaces !== previous;
    if (!workspacesChanged && projects === previousProjects) return;
    const removedFrom = previous ?? [];
    previous = workspaces;
    previousProjects = projects;
    // Select a replacement before removing the tabs of a closed workspace.
    reconcileNavigationSelection(projects, workspaces);
    if (!workspacesChanged) return;
    workspaceCreateProgressStore.getState().reconcileHydratedWorkspaceCreateProgress(workspaces);
    const removedWorkspaceIds = removedFrom
      .filter((workspace) => !workspaces.some((next) => next.id === workspace.id))
      .map((workspace) => workspace.id);
    if (removedWorkspaceIds.length > 0) chatStore.getState().removeWorkspaceTaskCounts(removedWorkspaceIds);
  });
}
