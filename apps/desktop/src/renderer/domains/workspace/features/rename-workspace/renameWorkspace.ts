import { daemonClient } from "@renderer/transport/daemon";
import { updateWorkspace } from "../../queries/workspaceCache";
import { getWorkspace, getWorkspaces } from "../../queries/workspaceLookups";

/**
 * Renames one workspace: the list shows the new name at once and the daemon
 * stores it; a failed write restores the previous name.
 */
export async function renameWorkspace(input: {
  projectId: string;
  workspaceId: string;
  name: string;
}): Promise<void> {
  const projectId = input.projectId;
  if (!projectId) {
    return;
  }
  const previous = getWorkspace(input.workspaceId);
  const showName = (name: string) =>
    updateWorkspace(input.workspaceId, (workspace) => {
      workspace.name = name;
    });
  showName(input.name.trim());
  try {
    await daemonClient.call("workspace.rename", { workspaceId: input.workspaceId, name: input.name.trim() });
  } catch (error) {
    if (previous) showName(previous.name);
    throw error;
  }
}

/** Renames one managed workspace branch in git and mirrors the new branch in renderer store state. */
export async function renameWorkspaceBranch(input: {
  projectId: string;
  workspaceId: string;
  branch: string;
}) {
  const normalizedBranch = input.branch.trim();
  const projectId = input.projectId;
  if (!projectId || !input.workspaceId || !normalizedBranch) {
    return;
  }

  const workspace = getWorkspaces().find(
    (item) => item.id === input.workspaceId && item.projectId === projectId && item.kind !== "primary",
  );
  if (!workspace) {
    return;
  }

  const workspaceWorktreePath = workspace.localPath;
  if (!workspaceWorktreePath || workspace.branch === normalizedBranch) {
    return;
  }

  try {
    await daemonClient.call("git.renameBranch", {
      workspaceId: input.workspaceId,
      nextBranch: normalizedBranch,
    });
    updateWorkspace(input.workspaceId, (draft) => {
      draft.branch = normalizedBranch;
    });
  } catch (error) {
    console.error("Failed to rename workspace branch", error);
    throw error;
  }
}
