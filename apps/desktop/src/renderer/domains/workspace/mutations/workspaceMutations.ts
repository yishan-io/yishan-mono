import { daemonClient } from "@renderer/transport/daemon";
import {
  refreshWorkspaceLists,
  removeWorkspace,
  updateWorkspace,
  updateWorkspaceGroup,
} from "../queries/workspaceCache";
import { getWorkspace, getWorkspaces } from "../queries/workspaceLookups";

type CreateWorkspaceInput = {
  projectId: string;
  name: string;
  sourceBranch: string;
  targetBranch: string;
  localTaskId?: string;
  taskRun?: {
    agentKind: string;
    prompt: string;
    model?: string;
  };
};

const WORKSPACE_CREATE_TIMEOUT_MS = 40 * 60 * 1_000;

/**
 * Asks the daemon to create a workspace and returns its id once accepted. Its progress
 * and a later failure arrive as daemon events, which also refetch the lists.
 */
export async function createWorkspace(input: CreateWorkspaceInput): Promise<string> {
  const { id } = await daemonClient.call(
    "workspace.create",
    {
      projectId: input.projectId,
      workspaceName: input.name,
      branch: input.targetBranch,
      sourceBranch: input.sourceBranch,
      localTaskId: input.localTaskId,
      taskRun: input.taskRun,
    },
    WORKSPACE_CREATE_TIMEOUT_MS,
  );
  return id;
}

/**
 * Closes one workspace or local folder. It leaves the list at once; a refused
 * close lists it again and rejects. A failed cleanup arrives as a daemon event.
 */
export async function closeWorkspace(workspaceId: string, options?: { removeBranch?: boolean }): Promise<void> {
  removeWorkspace(workspaceId);
  try {
    await daemonClient.call("workspace.close", {
      workspaceId,
      removeBranch: options?.removeBranch ?? false,
      forceWorktree: true,
      forceBranch: true,
    });
  } catch (error) {
    await refreshWorkspaceLists().catch((cause) => console.error("Failed to reload workspaces", cause));
    throw error;
  }
}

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

/** The name and look of a local folder; a field left out stays as it is. */
export type FolderChanges = { name?: string; icon?: string; color?: string };

/**
 * Stores a local folder's name, icon and color: the list shows them at once
 * and the daemon stores them; a failed write restores the previous values.
 */
export async function updateFolder(workspaceId: string, changes: FolderChanges): Promise<void> {
  const previous = getWorkspace(workspaceId);
  if (!previous) return;
  const show = (values: FolderChanges) =>
    updateWorkspace(workspaceId, (workspace) => {
      if (values.name !== undefined) workspace.name = values.name;
      if (values.icon !== undefined) workspace.icon = values.icon;
      if (values.color !== undefined) workspace.color = values.color;
    });
  show(changes);
  try {
    await daemonClient.call("workspace.update", { workspaceId, ...changes });
  } catch (error) {
    show({ name: previous.name, icon: previous.icon ?? "", color: previous.color ?? "" });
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

/**
 * Moves a workspace before or after another one of the same project (or the
 * folder group). The list updates at once; the group's new order is then
 * stored on the daemon, and a failed write restores the previous order.
 */
export async function reorderWorkspace(input: {
  draggedWorkspaceId: string;
  targetWorkspaceId: string;
  position: "before" | "after";
}): Promise<void> {
  if (!input.draggedWorkspaceId || !input.targetWorkspaceId || input.draggedWorkspaceId === input.targetWorkspaceId) {
    return;
  }
  const dragged = getWorkspace(input.draggedWorkspaceId);
  const target = getWorkspace(input.targetWorkspaceId);
  const sameGroup = dragged && target && dragged.projectId === target.projectId && dragged.nodeId === target.nodeId;
  if (!dragged || !sameGroup) return;

  let previousOrder: string[] = [];
  updateWorkspaceGroup(dragged.id, (draft) => {
    previousOrder = draft.map((workspace) => workspace.id);
    const from = draft.findIndex((workspace) => workspace.id === input.draggedWorkspaceId);
    if (from < 0) return;
    const [moved] = draft.splice(from, 1);
    const to = draft.findIndex((workspace) => workspace.id === input.targetWorkspaceId);
    if (!moved || to < 0) return;
    draft.splice(input.position === "after" ? to + 1 : to, 0, moved);
  });

  const groupIds = getWorkspaces()
    .filter((workspace) => workspace.projectId === dragged.projectId && workspace.nodeId === dragged.nodeId)
    .map((workspace) => workspace.id);
  try {
    await daemonClient.call("project.reorderWorkspaces", { workspaceIds: groupIds });
  } catch (error) {
    updateWorkspaceGroup(dragged.id, (draft) => {
      draft.sort((left, right) => previousOrder.indexOf(left.id) - previousOrder.indexOf(right.id));
    });
    console.error("Failed to save workspace order", error);
  }
}
