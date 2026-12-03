import { daemonClient } from "@renderer/transport/daemon";
import { queryOptions, skipToken } from "@tanstack/react-query";

/** What git knows about a workspace's repository. Workspace ids are unique, so the keys carry no scope. */
export const branchQueries = {
  /** The repository's branches; asked again on every mount, since git changes them outside the app. */
  list: (workspaceId: string | undefined) =>
    queryOptions({
      queryKey: ["workspace-branches", workspaceId],
      queryFn: workspaceId ? () => daemonClient.call("git.branches", { workspaceId }) : skipToken,
      staleTime: 0,
    }),

  /** The repository's git `user.name`; "" when git has none, which is asked again. */
  authorName: (workspaceId: string | undefined) =>
    queryOptions({
      queryKey: ["workspace-git-author", workspaceId],
      queryFn: workspaceId ? async () => (await daemonClient.call("git.authorName", { workspaceId })) ?? "" : skipToken,
      staleTime: (query) => (query.state.data ? Number.POSITIVE_INFINITY : 0),
    }),
};
