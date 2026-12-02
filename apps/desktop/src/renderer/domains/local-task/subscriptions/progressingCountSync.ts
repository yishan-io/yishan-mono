import { getWorkspaces, isWorkspaceListLoaded } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { refreshProgressingLocalTaskCount } from "../commands/localTaskCommands";

/**
 * Refetches the progressing Local Task count when the workspace list changes:
 * creating, closing or changing the state of a workspace can move its linked
 * tasks in or out of progress.
 */
export function startProgressingCountSync(): () => void {
  let previous = isWorkspaceListLoaded() ? getWorkspaces() : undefined;
  return rendererQueryClient.getQueryCache().subscribe(() => {
    if (!isWorkspaceListLoaded()) return;
    const workspaces = getWorkspaces();
    if (workspaces === previous) return;
    previous = workspaces;
    void refreshProgressingLocalTaskCount().catch((error) =>
      console.error("Failed to refresh the progressing Local Task count", error),
    );
  });
}
