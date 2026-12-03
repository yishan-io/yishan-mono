import { daemonClient } from "@renderer/transport/daemon";
import { trackSessionScope } from "../../project/sessionScope";
import { updateCachedProjects } from "../../queries/workspaceCache";
import { getWorkspace } from "../../queries/workspaceLookups";
import { workspaceStore } from "../../state/workspaceStore";

/** Deletes one project in the local daemon and then removes it from local store state. */
export async function deleteProject(projectId: string): Promise<void> {
  if (!projectId.trim()) throw new Error("A project ID is required to delete a project");
  const scope = trackSessionScope();
  try {
    const selectedOrganizationId = scope.organizationId;
    if (!selectedOrganizationId) throw new Error("An organization is required to delete a project");
    await daemonClient.call("project.delete", { organizationId: selectedOrganizationId, projectId });
    if (!scope.isCurrent()) return;

    // Clear the selection first, so the cleanup that follows the removal sees it.
    const navigation = workspaceStore.getState();
    if (navigation.activeProjectId === projectId) {
      navigation.setSelection({ projectId: "" });
    }
    const activeWorkspace = getWorkspace(navigation.activeWorkspaceId);
    if (activeWorkspace && activeWorkspace.projectId === projectId) {
      navigation.setSelection({ workspaceId: "" });
    }
    updateCachedProjects((draft) => {
      const index = draft.findIndex((candidate) => candidate.id === projectId);
      if (index >= 0) draft.splice(index, 1);
    });
  } finally {
    scope.dispose();
  }
}
