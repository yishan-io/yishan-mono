import { chatStore, releasePiSession } from "@renderer/domains/agent";
import { resolveTabForWorkspace, retainWorkspaceTabs, tabStore } from "@renderer/domains/workbench";
import { getWorkspaces } from "../state/workspaceLookups";
import { workspaceSelectionStore } from "../state/workspaceSelectionStore";
import type { WorkspaceItem } from "../workspaceTypes";

/** Reconciles tab/chat state after workspace list changes in workspace store. */
export async function syncTabStoreWithWorkspace(previousWorkspaces: WorkspaceItem[]): Promise<void> {
  // Lazy import: the agent index pulls the chat UI graph; loading it eagerly
  // re-enters the workspace index mid-eval in vite-node test graphs.
  const nextWorkspaceIds = getWorkspaces().map((workspace) => workspace.id);
  const removedWorkspaceIds = previousWorkspaces
    .filter((workspace) => !nextWorkspaceIds.includes(workspace.id))
    .map((workspace) => workspace.id);

  const removedAgentChatTabs = tabStore
    .getState()
    .tabs.filter((tab) => removedWorkspaceIds.includes(tab.workspaceId) && tab.kind === "agent-chat");
  // The daemon stops a closed workspace's sessions itself, and a workspace that only left the
  // current scope (an organization switch) keeps them running: release, do not stop.
  for (const tab of removedAgentChatTabs) releasePiSession(tab.id);

  retainWorkspaceTabs(nextWorkspaceIds);

  // Re-resolve the tab for the current workspace after the list changes.
  // workspaceSelectionStore is the single source of truth for which workspace
  // is active; tabStore only needs to know which tab to show for it.
  resolveTabForWorkspace(workspaceSelectionStore.getState().activeWorkspaceId);

  if (removedWorkspaceIds.length > 0) {
    chatStore.getState().removeWorkspaceTaskCounts(removedWorkspaceIds);
  }
}
