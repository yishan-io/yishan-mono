import { sessionStore } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { getProjects } from "../queries/projectLookups";
import { refreshProjects } from "../queries/workspaceCache";

/** Promotes one git-local project and applies the authoritative response to local state. */
export async function promoteGitLocalProject(projectId: string, remoteUrl: string): Promise<void> {
  const project = getProjects().find((candidate) => candidate.id === projectId);
  const selectedOrganizationId = sessionStore.getState().selectedOrganizationId;
  if (project?.sourceType !== "git-local" || !selectedOrganizationId || !remoteUrl.trim()) {
    return;
  }

  try {
    await daemonClient.call("project.promoteGit", {
      organizationId: selectedOrganizationId,
      projectId,
      remoteUrl: remoteUrl.trim(),
    });
    if (sessionStore.getState().selectedOrganizationId !== selectedOrganizationId) {
      return;
    }
    await refreshProjects();
  } catch (error) {
    console.error("Failed to promote git-local project", { projectId, remoteUrl, error });
    throw new Error(getErrorMessage(error));
  }
}
