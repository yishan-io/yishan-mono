import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions, skipToken } from "@tanstack/react-query";

/** The branches of workspaces. Workspace ids are unique, so the keys carry no scope. */
export const branchQueries = {
  /** The checked out branch; asked again on every mount, since a terminal can switch it. No id asks nothing. */
  current: (workspaceId: string | undefined) =>
    queryOptions({
      queryKey: ["git-current-branch", workspaceId],
      queryFn: workspaceId
        ? async () => (await daemonClient.call("git.inspect", { workspaceId })).currentBranch ?? ""
        : skipToken,
      networkMode: "always",
      staleTime: 0,
    }),
};
