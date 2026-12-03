import { useSelectedWorkspace } from "@renderer/domains/workspace";
import { useEffect } from "react";
import { refreshWorkspaceGitChanges } from "../commands/gitProjectionCommands";
import { gitProjectionStore } from "../state/gitProjectionStore";

/** Refreshes the selected workspace's git changes when it is selected and whenever its worktree changes. */
export function useSelectedWorkspaceGitSync(): void {
  const { workspaceId, workspace } = useSelectedWorkspace();
  const worktreePath = workspace?.localPath;
  const refreshVersion = gitProjectionStore((state) =>
    worktreePath ? (state.gitRefreshVersionByWorktreePath[worktreePath] ?? 0) : 0,
  );

  useEffect(() => {
    // The version is only a trigger.
    void refreshVersion;
    if (workspaceId && worktreePath) void refreshWorkspaceGitChanges(workspaceId);
  }, [workspaceId, worktreePath, refreshVersion]);
}
