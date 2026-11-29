import type { QueryScope } from "@renderer/domains/session";
import { queryOptions } from "@tanstack/react-query";
import { listProjectsByOrg } from "../daemon/projectDaemonClient";

export const projectKeys = {
  all: (scope: QueryScope) => [scope, "project"] as const,
  listWithWorkspaces: (scope: QueryScope) => [...projectKeys.all(scope), "list-with-workspaces"] as const,
};

export const projectQueries = {
  /**
   * The organization's projects, each with this host's live workspaces, in
   * stored order. Without an organization there are no projects.
   */
  listWithWorkspaces: (scope: QueryScope) =>
    queryOptions({
      queryKey: projectKeys.listWithWorkspaces(scope),
      queryFn: () => (scope.organizationId ? listProjectsByOrg(scope.organizationId) : Promise.resolve([])),
    }),
};
