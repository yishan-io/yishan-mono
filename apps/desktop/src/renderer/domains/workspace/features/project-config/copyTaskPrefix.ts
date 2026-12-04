import { writeClipboardText } from "@renderer/platform/clipboard";
import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { getProjects } from "../../queries/projectLookups";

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
