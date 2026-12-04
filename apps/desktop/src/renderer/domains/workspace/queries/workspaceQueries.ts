import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { LOCAL_FOLDER_PROJECT_ID } from "@shared/workspace/localFolderProjectId";
import { queryOptions } from "@tanstack/react-query";

export const workspaceKeys = {
  all: (scope: QueryScope) => [scope, "workspace"] as const,
  localFolders: (scope: QueryScope) => [...workspaceKeys.all(scope), "local-folders"] as const,
};

/** A folder as it is cached: the daemon has no project for it, so it gets the id of the folder group it shows under. */
export function toListedFolder(folder: WorkspaceRecord): WorkspaceRecord {
  return { ...folder, projectId: LOCAL_FOLDER_PROJECT_ID };
}

export const workspaceQueries = {
  /**
   * The local folder workspaces of the organization in stored order. With an organization, folders that predate
   * organization scoping join it first (idempotent on the daemon).
   */
  localFolders: (scope: QueryScope) =>
    queryOptions({
      queryKey: workspaceKeys.localFolders(scope),
      // Read through useQueryCacheData, which is no observer: collecting it would empty the app.
      gcTime: Number.POSITIVE_INFINITY,
      queryFn: async (): Promise<WorkspaceRecord[]> => {
        if (scope.organizationId)
          await daemonClient.call("workspace.adoptLocalFolders", { organizationId: scope.organizationId });
        const folders = await daemonClient.call("workspace.listLocalFolders", {
          organizationId: scope.organizationId || undefined,
        });
        return folders.map(toListedFolder);
      },
    }),
};
