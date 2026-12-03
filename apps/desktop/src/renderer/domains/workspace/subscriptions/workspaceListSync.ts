import { rendererQueryClient } from "@renderer/query/queryClient";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { resolveNavigationSelection } from "../navigation/navigationSelection";
import { getProjects, getVisibleProjectIds } from "../queries/projectLookups";
import { getWorkspaces, isWorkspaceListLoaded } from "../queries/workspaceLookups";
import { workspaceStore } from "../state/workspaceStore";

/** Keeps the navigation selection on a project and workspace that are still shown. */
function reconcileNavigationSelection(projects: ProjectWithWorkspaces[], workspaces: WorkspaceRecord[]): void {
  const navigation = workspaceStore.getState();
  const selection = resolveNavigationSelection({
    projects,
    workspaces,
    visibleProjectIds: getVisibleProjectIds(),
    previousSelectedProjectId: navigation.activeProjectId,
    previousSelectedWorkspaceId: navigation.activeWorkspaceId,
  });
  navigation.setSelection({ projectId: selection.selectedProjectId, workspaceId: selection.selectedWorkspaceId });
}

/**
 * Follows the loaded workspace list, whatever changed it (a refetch, a close,
 * a deletion, a daemon event): the selection moves off projects and
 * workspaces that are no longer shown. Nothing runs until the list is loaded,
 * so tabs restored at start survive until the first load.
 */
export function startWorkspaceListSync(): () => void {
  // A list already loaded is the baseline; at app start nothing is loaded yet.
  let previous: WorkspaceRecord[] | undefined = isWorkspaceListLoaded() ? getWorkspaces() : undefined;
  let previousProjects: ProjectWithWorkspaces[] | undefined = previous ? getProjects() : undefined;
  return rendererQueryClient.getQueryCache().subscribe(() => {
    if (!isWorkspaceListLoaded()) return;
    const workspaces = getWorkspaces();
    const projects = getProjects();
    if (workspaces === previous && projects === previousProjects) return;
    previous = workspaces;
    previousProjects = projects;
    reconcileNavigationSelection(projects, workspaces);
  });
}
