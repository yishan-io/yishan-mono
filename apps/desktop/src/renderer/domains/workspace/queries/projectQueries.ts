import type { QueryScope } from "@renderer/domains/session";
import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions } from "@tanstack/react-query";
import type { ProjectWithWorkspaces } from "@yishan-io/core/daemon/generated";

export const projectKeys = {
  all: (scope: QueryScope) => [scope, "project"] as const,
  listWithWorkspaces: (scope: QueryScope) => [...projectKeys.all(scope), "list-with-workspaces"] as const,
};

export const projectQueries = {
  /**
   * The projects with this host's live workspaces, in stored order, as the
   * daemon sends them.
   */
  listWithWorkspaces: (scope: QueryScope) =>
    queryOptions({
      queryKey: projectKeys.listWithWorkspaces(scope),
      // Read through useQueryCacheData, which is no observer: collecting it would empty the app.
      gcTime: Number.POSITIVE_INFINITY,
      queryFn: async (): Promise<ProjectWithWorkspaces[]> => await daemonClient.call("project.listWithWorkspaces"),
    }),
};
