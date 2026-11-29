import { getQueryScope } from "@renderer/domains/session";
import { rendererQueryClient } from "@renderer/queryClient";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { EMPTY_PROJECT_SNAPSHOT, type ProjectSnapshot, projectKeys } from "../../project/queries/projectKeys";
import { workspaceKeys } from "../queries/workspaceQueries";
import type { WorkspaceItem } from "../workspaceTypes";

/**
 * Test seeding for workspace data. Writes the cached data of the current
 * session scope that the workspace lookups read: project workspaces into the
 * project snapshot, local folders into the folder query.
 */
export function seedWorkspaces(workspaces: WorkspaceItem[]): void {
  const isFolder = (workspace: WorkspaceItem) =>
    workspace.kind === "folder" || workspace.projectId === LOCAL_FOLDER_PROJECT_ID;
  const scope = getQueryScope();
  rendererQueryClient.setQueryData<ProjectSnapshot>(projectKeys.listWithWorkspaces(scope), (snapshot) => ({
    ...(snapshot ?? EMPTY_PROJECT_SNAPSHOT),
    workspaces: workspaces.filter((workspace) => !isFolder(workspace)),
  }));
  rendererQueryClient.setQueryData<WorkspaceItem[]>(workspaceKeys.localFolders(scope), workspaces.filter(isFolder));
}

/** Clears seeded workspaces. */
export function resetSeededWorkspaces(): void {
  seedWorkspaces([]);
}
