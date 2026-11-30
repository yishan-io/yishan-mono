import { collectLeaves, removeTabFromPane } from "../state/split-pane";
import { splitPaneStore } from "../state/splitPaneStore";
import { tabStore } from "../state/tabStore";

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

/** Closes one tab, selecting the tab its pane (or workspace) shows next. */
export function closeTab(tabId: string): void {
  const tab = tabStore.getState().tabs.find((candidate) => candidate.id === tabId);
  if (!tab) {
    return;
  }

  // Keyboard/menu paths still have the tab in the split layout: derive the preference from it. Without
  // one, `closeTabState` falls back to its workspace-wide neighbor rule.
  const preferredSelectedTabId = resolvePreferredSelectionAfterClose(tab.workspaceId, tabId);
  if (preferredSelectedTabId) {
    tabStore.getState().closeTab(tabId, { preferredSelectedTabId });
  } else {
    tabStore.getState().closeTab(tabId);
  }
}

/** Closes unpinned sibling tabs of one tab's workspace. */
export function closeOtherTabs(tabId: string): void {
  if (!tabStore.getState().tabs.some((tab) => tab.id === tabId)) {
    return;
  }

  tabStore.getState().closeOtherTabs(tabId);
}

/** Closes all unpinned tabs of one tab's workspace. */
export function closeAllTabs(tabId: string): void {
  if (!tabStore.getState().tabs.some((tab) => tab.id === tabId)) {
    return;
  }

  tabStore.getState().closeAllTabs(tabId);
}
