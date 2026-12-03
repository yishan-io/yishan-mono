import { daemonClient } from "@renderer/transport/daemon";
import { updateWorkspaceGroup } from "../../../queries/workspaceCache";
import { getWorkspace, getWorkspaces } from "../../../queries/workspaceLookups";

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
