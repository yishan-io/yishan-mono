import type { QueryScope } from "@renderer/domains/session";
import { queryOptions } from "@tanstack/react-query";
import { adoptAndListLocalFolders, listLocalFolders } from "../commands/localFolderCommands";

export const workspaceKeys = {
  all: (scope: QueryScope) => [scope, "workspace"] as const,
  localFolders: (scope: QueryScope) => [...workspaceKeys.all(scope), "local-folders"] as const,
};

export const workspaceQueries = {
  /**
   * The local folder workspaces of the organization, in stored order. With an
   * organization, folders that predate organization scoping join it first
   * (idempotent on the daemon).
   */
  localFolders: (scope: QueryScope) =>
    queryOptions({
      queryKey: workspaceKeys.localFolders(scope),
      queryFn: () => (scope.organizationId ? adoptAndListLocalFolders(scope.organizationId) : listLocalFolders()),
    }),
};
