import { getPreference } from "@renderer/domains/preferences";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { createProject } from "../../mutations/projectMutations";
import { projectPrimaryWorkspace } from "../../queries/projectLookups";
import { workspacePreference } from "../../queries/workspacePreference";
import { workspaceStore } from "../../state/workspaceStore";
import { pickRandomProjectColor, pickRandomProjectIcon } from "./randomProjectLook";

/** Creates one project with the default settings and a random look, and selects it or its folder. */
export async function createAndSelectProject(input: {
  name: string;
  taskPrefix: string;
  path?: string;
  gitUrl?: string;
}): Promise<void> {
  const { isDefaultContextEnabled } = await getPreference(workspacePreference);
  const created = await createProject({
    name: input.name.trim(),
    taskPrefix: input.taskPrefix.trim(),
    localPath: input.path?.trim() || undefined,
    repoUrl: input.gitUrl?.trim() || undefined,
    contextEnabled: isDefaultContextEnabled,
    icon: pickRandomProjectIcon(),
    color: pickRandomProjectColor(),
  });

  const { activateProject, activateWorkspace } = workspaceStore.getState();
  if (created?.folder) activateWorkspace({ workspaceId: created.folder.id, projectId: LOCAL_FOLDER_PROJECT_ID });
  if (created?.project) {
    const workspaceId = projectPrimaryWorkspace(created.project)?.id ?? "";
    activateProject({ projectId: created.project.id, workspaceId });
  }
}
