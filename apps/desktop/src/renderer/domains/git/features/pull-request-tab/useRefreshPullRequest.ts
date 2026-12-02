import { getErrorMessage } from "@shared/errors/getErrorMessage";
import { useState } from "react";
import { refreshWorkspacePullRequest } from "../../commands/gitProjectionCommands";

/** Re-checks the workspace's pull request and tracks how that went. */
export function useRefreshPullRequest(workspaceId: string) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = async () => {
    if (!workspaceId || isRefreshing) return;
    setIsRefreshing(true);
    setError(null);
    try {
      await refreshWorkspacePullRequest(workspaceId);
    } catch (cause: unknown) {
      console.error("[PullRequestTabView] refresh failed", cause);
      setError(getErrorMessage(cause));
    } finally {
      setIsRefreshing(false);
    }
  };

  return { isRefreshing, error, refresh, clearError: () => setError(null) };
}
