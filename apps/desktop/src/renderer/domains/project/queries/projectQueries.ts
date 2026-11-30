import type { QueryScope } from "@renderer/domains/session";
import type { ProjectWithWorkspaces } from "@shared/contracts/generated/daemon";
import { queryOptions } from "@tanstack/react-query";
import { listProjectsByOrg } from "../daemon/projectDaemonClient";
import { EMPTY_PROJECTS, projectKeys } from "./projectKeys";

export { projectKeys } from "./projectKeys";

export const projectQueries = {
  /**
   * The organization's projects with this host's live workspaces, in stored
   * order, as the daemon sends them. Without an organization there are none.
   */
  listWithWorkspaces: (scope: QueryScope) =>
    queryOptions({
      queryKey: projectKeys.listWithWorkspaces(scope),
      queryFn: async (): Promise<ProjectWithWorkspaces[]> =>
        scope.organizationId ? await listProjectsByOrg(scope.organizationId) : EMPTY_PROJECTS,
    }),
};
