import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { queryOptions } from "@tanstack/react-query";

export const workspaceKeys = {
  all: (scope: QueryScope) => [scope, "workspace"] as const,
  localFolders: (scope: QueryScope) => [...workspaceKeys.all(scope), "local-folders"] as const,
};

export const workspaceQueries = {
  /**
   * The local folder workspaces of the organization in stored order, as the
   * daemon sends them. With an organization, folders that predate
   * organization scoping join it first (idempotent on the daemon).
   */
  localFolders: (scope: QueryScope) =>
    queryOptions({
      queryKey: workspaceKeys.localFolders(scope),
      queryFn: async (): Promise<WorkspaceRecord[]> => {
        if (scope.organizationId)
          await daemonClient.call("workspace.adoptLocalFolders", { organizationId: scope.organizationId });
        return await daemonClient.call("workspace.listLocalFolders", {
          organizationId: scope.organizationId || undefined,
        });
      },
    }),
};
