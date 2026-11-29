import type { QueryScope } from "@renderer/domains/session";
import { queryOptions } from "@tanstack/react-query";
import { listProjectsByOrg } from "../daemon/projectDaemonClient";
import { EMPTY_PROJECT_SNAPSHOT, type ProjectSnapshot, projectKeys } from "./projectKeys";
import { toProjectSnapshot } from "./projectSnapshot";

export { projectKeys } from "./projectKeys";

export const projectQueries = {
  /**
   * The organization's projects with this host's live workspaces, in stored
   * order, mapped for the navigator. Without an organization there are none.
   */
  listWithWorkspaces: (scope: QueryScope) =>
    queryOptions({
      queryKey: projectKeys.listWithWorkspaces(scope),
      queryFn: async (): Promise<ProjectSnapshot> =>
        scope.organizationId
          ? toProjectSnapshot(await listProjectsByOrg(scope.organizationId))
          : EMPTY_PROJECT_SNAPSHOT,
    }),
};
