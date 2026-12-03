import { getPreference, workspacePreference } from "@renderer/domains/preferences";
import { i18n } from "@renderer/i18n";
import { daemonClient } from "@renderer/transport/daemon";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { projectPrimaryWorkspace } from "../../project/projectRules";
import { pickRandomProjectColor, pickRandomProjectIcon } from "../../project/randomProjectLook";
import { trackSessionScope } from "../../project/sessionScope";
import { updateCachedProjects, updateLocalFolders } from "../../queries/workspaceCache";
import { workspaceStore } from "../../state/workspaceStore";
import { invalidateWorkspaceViews } from "../../viewInvalidation";

/** Creates one project and selects it; a local path without git becomes a local folder. */
export async function createProject(input: {
  name: string;
  taskPrefix: string;
  path?: string;
  gitUrl?: string;
}): Promise<void> {
  const scope = trackSessionScope();
  try {
    const { organizationId } = scope;
    if (!organizationId) throw new Error(i18n.t("project.notice.noOrganization"));
    const { isDefaultContextEnabled } = await getPreference(workspacePreference);
    const { project, folder } = await daemonClient.call("project.create", {
      organizationId,
      name: input.name.trim(),
      taskPrefix: input.taskPrefix.trim(),
      localPath: input.path?.trim() || undefined,
      repoUrl: input.gitUrl?.trim() || undefined,
      contextEnabled: isDefaultContextEnabled,
      icon: pickRandomProjectIcon(),
      color: pickRandomProjectColor(),
    });
    if (!scope.isCurrent()) return;

    // The daemon has opened the checkout or folder: show it and select it.
    const navigation = workspaceStore.getState();
    if (folder) {
      updateLocalFolders((draft) => {
        draft.push(folder);
      });
      invalidateWorkspaceViews([folder.localPath]);
      navigation.activateWorkspace({ workspaceId: folder.id, projectId: LOCAL_FOLDER_PROJECT_ID });
    }

    if (project) {
      updateCachedProjects((draft) => {
        draft.push(project);
      });
      const primary = projectPrimaryWorkspace(project);
      if (primary) invalidateWorkspaceViews([primary.localPath]);
      navigation.activateProject({ projectId: project.id, workspaceId: primary?.id ?? "" });
    }
  } finally {
    scope.dispose();
  }
}
