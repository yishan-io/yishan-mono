import { fetchLatestQuery } from "@renderer/query/queryClient";
import { useMutation } from "@tanstack/react-query";
import { pullRequestQueries } from "../../queries/pullRequestQueries";

/** Looks the workspace's pull request up again. */
export function useRefreshPullRequest(workspaceId: string) {
  const { mutate, isPending, error, reset } = useMutation({
    networkMode: "always",
    mutationFn: () => fetchLatestQuery(pullRequestQueries.live(workspaceId)),
  });
  return { isRefreshing: isPending, error: error?.message ?? null, refresh: () => mutate(), clearError: reset };
}
