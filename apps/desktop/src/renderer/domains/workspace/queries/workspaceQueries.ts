import type { QueryScope } from "@renderer/domains/session";
import type { WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { queryOptions } from "@tanstack/react-query";
import { getWorkspaceRpc } from "../daemon/daemonWorkspaceClient";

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
        const workspaceRpc = await getWorkspaceRpc();
        if (scope.organizationId) await workspaceRpc.adoptLocalFolders(scope.organizationId);
        return await workspaceRpc.listLocalFolders(scope.organizationId || undefined);
      },
    }),
};
