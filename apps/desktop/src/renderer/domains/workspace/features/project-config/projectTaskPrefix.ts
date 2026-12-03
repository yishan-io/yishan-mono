import { sessionStore } from "@renderer/domains/session";
import { writeClipboardText } from "@renderer/platform/clipboard";
import { daemonClient } from "@renderer/transport/daemon";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { getProjects } from "../../queries/projectLookups";
import { updateCachedProjects } from "../../queries/workspaceCache";

/** Ensures one project's immutable task prefix and applies it to local state. */
export async function ensureProjectTaskPrefix(projectId: string): Promise<void> {
  const project = getProjects().find((candidate) => candidate.id === projectId);
  const selectedOrganizationId = sessionStore.getState().selectedOrganizationId;
  if (!project || !selectedOrganizationId) {
    return;
  }

  try {
    const updatedProject = await daemonClient.call("project.ensureTaskPrefix", {
      organizationId: selectedOrganizationId,
      projectId,
    });
    if (!updatedProject.taskPrefix) {
      throw new Error("Backend project response is missing task prefix");
    }
    const taskPrefix = updatedProject.taskPrefix;
    updateCachedProjects((draft) => {
      const cached = draft.find((candidate) => candidate.id === projectId);
      if (cached) cached.taskPrefix = taskPrefix;
    });
  } catch (error) {
    console.error("Failed to ensure project task prefix", error);
    throw new Error(getErrorMessage(error));
  }
}

/** Copies one project's task prefix to the system clipboard. */
export async function copyProjectTaskPrefix(projectId: string): Promise<void> {
  const project = getProjects().find((candidate) => candidate.id === projectId);
  const taskPrefix = project?.taskPrefix?.trim();
  if (!taskPrefix) {
    return;
  }

  try {
    await writeClipboardText(taskPrefix);
  } catch (error) {
    console.error("Failed to copy project task prefix", error);
    throw new Error(getErrorMessage(error));
  }
}
