import { collectLeaves, removeTabFromPane } from "../../../domains/workbench/split-pane";
import { splitPaneStore } from "../../../domains/workbench/state/splitPaneStore";
import type { CloseTabOptions, TabStoreState } from "../../../domains/workbench/state/tabStore";
import { tabStore } from "../../../domains/workbench/state/tabStore";
import { getActiveWorkspaceId } from "../state/activeWorkspaceScope";

type TabStoreFacade = typeof tabStore & {
  getState?: () => TabStoreState;
};

/** Reads tab store state for both real Zustand stores and selector-only test doubles. */
export function readTabStoreState(): TabStoreState {
  const facade = tabStore as TabStoreFacade;
  if (typeof facade.getState === "function") {
    return facade.getState();
  }

  return (tabStore as unknown as (selector: (state: TabStoreState) => TabStoreState) => TabStoreState)(
    (state) => state,
  );
}

/**
 * Derives the tab that should remain selected after closing `tabId`, based on the
 * split-pane layout: the tab the surviving/active pane will select.
 *
 * Uses the pure `removeTabFromPane` so the command mirrors exactly what the pane
 * layer computes when it unregisters the tab (pane-local neighbor, or the
 * remaining pane's selection after a collapse). Returns undefined when there is
 * no layout or the tab is not placed in one yet (falls back to the neighbor rule).
 */
function resolvePreferredSelectionAfterClose(workspaceId: string, tabId: string): string | undefined {
  const layout = splitPaneStore.getState().layoutByWorkspaceId[workspaceId];
  if (!layout) {
    return undefined;
  }
  const nextLayout = removeTabFromPane(layout, tabId);
  if (!nextLayout) {
    return undefined;
  }
  const nextActivePane = collectLeaves(nextLayout.root).find((pane) => pane.id === nextLayout.activePaneId);
  return nextActivePane?.selectedTabId || undefined;
}

/** Closes one tab and requests backend session closure when needed. */
export function closeTab(tabId: string, options?: CloseTabOptions): void {
  const snapshot = readTabStoreState();
  const tab = snapshot.tabs.find((candidate) => candidate.id === tabId);
  if (!tab) {
    return;
  }

  // Pane-aware preference: the ✕-button path passes the surviving pane's selected
  // tab explicitly (the tab is already unregistered by then); keyboard/menu paths
  // get it derived from the layout here. Without a preference, `closeTabState`
  // falls back to its workspace-wide neighbor rule.
  const preferredSelectedTabId =
    options?.preferredSelectedTabId ?? resolvePreferredSelectionAfterClose(tab.workspaceId, tabId);
  if (preferredSelectedTabId) {
    snapshot.closeTab(tabId, { preferredSelectedTabId });
  } else {
    snapshot.closeTab(tabId);
  }
}

/** Closes unpinned sibling tabs for one workspace and closes associated backend sessions. */
export function closeOtherTabs(tabId: string): void {
  const snapshot = readTabStoreState();
  const target = snapshot.tabs.find((tab) => tab.id === tabId);
  if (!target) {
    return;
  }

  snapshot.closeOtherTabs(tabId);
}

/** Closes all unpinned tabs for one workspace and closes associated backend sessions. */
export function closeAllTabs(tabId: string): void {
  const snapshot = readTabStoreState();
  const target = snapshot.tabs.find((tab) => tab.id === tabId);
  if (!target) {
    return;
  }

  snapshot.closeAllTabs(tabId);
}

/** Sets one selected tab id in tab store state. */
export function setSelectedTab(tabId: string) {
  readTabStoreState().selectTab(tabId);
}

/** Toggles pinned state for one tab id. */
export function toggleTabPinned(tabId: string) {
  readTabStoreState().toggleTabPinned(tabId);
}

/** Retains only tabs that belong to the provided workspace ids; returns the removed tab ids. */
export function retainWorkspaceTabs(workspaceIds: string[]): string[] {
  const activeWorkspaceId = getActiveWorkspaceId();
  return tabStore.getState().retainWorkspaceTabs(workspaceIds, activeWorkspaceId);
}

/** Re-resolves the tab shown for one workspace after the selected workspace changed. */
export function resolveTabForWorkspace(workspaceId: string): void {
  tabStore.getState().resolveTabForWorkspace(workspaceId);
}

/** Selects one tab inside one pane of a workspace layout. */
export function paneSelectTab(workspaceId: string, paneId: string, tabId: string): void {
  splitPaneStore.getState().selectTab(workspaceId, paneId, tabId);
}

/** Registers one tab into its pane (auto-registration from pane views). */
export function registerTabInPane(workspaceId: string, tabId: string, paneId?: string): void {
  splitPaneStore.getState().registerTabInPane(workspaceId, tabId, paneId);
}

/** Removes one tab from its pane. */
export function unregisterTabFromPane(workspaceId: string, tabId: string): void {
  splitPaneStore.getState().unregisterTabFromPane(workspaceId, tabId);
}

/** Splits one workspace pane and places one tab in the new pane. */
export function splitWorkspacePane(
  workspaceId: string,
  input: {
    tabId: string;
    targetPaneId: string;
    direction: "horizontal" | "vertical";
    placement: "first" | "second";
  },
): void {
  splitPaneStore.getState().splitPane(workspaceId, input);
}

/** Moves one tab into another pane of the same workspace layout. */
export function moveTabToPane(workspaceId: string, tabId: string, targetPaneId: string): void {
  splitPaneStore.getState().moveTab(workspaceId, tabId, targetPaneId);
}

/** Reorders one tab relative to one target tab inside one pane. */
export function reorderPaneTab(
  workspaceId: string,
  paneId: string,
  draggedTabId: string,
  targetTabId: string,
  position: "before" | "after",
): void {
  splitPaneStore.getState().reorderTab(workspaceId, paneId, draggedTabId, targetTabId, position);
}

/** Sets the active pane of one workspace layout. */
export function setActivePane(workspaceId: string, paneId: string): void {
  splitPaneStore.getState().setActivePane(workspaceId, paneId);
}

/** Creates one adjacent pane with one tab in a workspace layout. */
export function createAdjacentPaneWithTab(
  workspaceId: string,
  input: {
    tabId: string;
    targetPaneId: string;
    direction: "horizontal" | "vertical";
    placement: "first" | "second";
  },
): void {
  splitPaneStore.getState().createAdjacentPaneWithTab(workspaceId, input);
}
