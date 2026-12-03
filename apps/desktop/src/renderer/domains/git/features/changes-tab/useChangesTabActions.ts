import { daemonClient } from "@renderer/transport/daemon";
import { useCallback } from "react";

type UseChangesTabActionsInput = {
  selectedWorkspaceId: string;
  selectedWorkspaceWorktreePath?: string;
  refreshChanges: () => Promise<void>;
};

export function useChangesTabActions({
  selectedWorkspaceId,
  selectedWorkspaceWorktreePath,
  refreshChanges,
}: UseChangesTabActionsInput) {
  const trackPaths = useCallback(
    async (relativePaths: string[]) => {
      if (!selectedWorkspaceWorktreePath || relativePaths.length === 0) {
        return;
      }
      await daemonClient.call("git.track", { workspaceId: selectedWorkspaceId, paths: relativePaths });
      await refreshChanges();
    },
    [refreshChanges, selectedWorkspaceId, selectedWorkspaceWorktreePath],
  );

  const revertPaths = useCallback(
    async (relativePaths: string[]) => {
      if (!selectedWorkspaceWorktreePath || relativePaths.length === 0) {
        return;
      }
      await daemonClient.call("git.revert", { workspaceId: selectedWorkspaceId, paths: relativePaths });
      await refreshChanges();
    },
    [refreshChanges, selectedWorkspaceId, selectedWorkspaceWorktreePath],
  );

  const unstagePaths = useCallback(
    async (relativePaths: string[]) => {
      if (!selectedWorkspaceWorktreePath || relativePaths.length === 0) {
        return;
      }
      await daemonClient.call("git.unstage", { workspaceId: selectedWorkspaceId, paths: relativePaths });
      await refreshChanges();
    },
    [refreshChanges, selectedWorkspaceId, selectedWorkspaceWorktreePath],
  );

  return { trackPaths, revertPaths, unstagePaths };
}
