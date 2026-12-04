import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { queryOptions } from "@tanstack/react-query";

export const projectKeys = {
  all: (scope: QueryScope) => [scope, "project"] as const,
  listWithWorkspaces: (scope: QueryScope) => [...projectKeys.all(scope), "list-with-workspaces"] as const,
};

export const projectQueries = {
  /**
   * The organization's projects with this host's live workspaces, in stored
   * order, as the daemon sends them. Without an organization there are none.
   */
  listWithWorkspaces: (scope: QueryScope) =>
    queryOptions({
      queryKey: projectKeys.listWithWorkspaces(scope),
      // Read through useQueryCacheData, which is no observer: collecting it would empty the app.
      gcTime: Number.POSITIVE_INFINITY,
      queryFn: async (): Promise<ProjectWithWorkspaces[]> =>
        scope.organizationId
          ? await daemonClient.call("project.listWithWorkspaces", { organizationId: scope.organizationId })
          : [],
    }),
};
