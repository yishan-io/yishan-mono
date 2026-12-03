import { rendererQueryClient } from "@renderer/query/queryClient";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { isFolderWorkspace } from "../projectRules";
import { getProjects, getVisibleProjectIds } from "../queries/projectLookups";
import { getWorkspaces, isWorkspaceListLoaded } from "../queries/workspaceLookups";
import { workspaceStore } from "../state/workspaceStore";

/**
 * Keeps the selected workspace (or local folder) or project while it is shown;
 * otherwise selects the first shown project that has a workspace. A folder is
 * kept but never chosen.
 */
function reconcileSelection(workspaces: WorkspaceRecord[]): void {
  const { activeProjectId, activeWorkspaceId, setSelection } = workspaceStore.getState();
  const visibleIds = getVisibleProjectIds();
  const shown = workspaces.filter((workspace) => visibleIds.includes(workspace.projectId));
  const selected = workspaces.find((workspace) => workspace.id === activeWorkspaceId);
  if (selected && (isFolderWorkspace(selected) || shown.includes(selected))) {
    setSelection({ projectId: selected.projectId, workspaceId: selected.id });
    return;
  }

  const isProjectShown = visibleIds.includes(activeProjectId);
  const projectId = isProjectShown ? activeProjectId : (shown[0]?.projectId ?? visibleIds[0] ?? "");
  const workspaceId = shown.find((workspace) => workspace.projectId === projectId)?.id ?? "";
  setSelection({ projectId, workspaceId });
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
    reconcileSelection(workspaces);
  });
}
