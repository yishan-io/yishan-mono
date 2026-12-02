import { useEffect, useRef } from "react";
import { selectLayoutByWorkspaceId, selectPaneForTab } from "../../state/paneSelectors";
import { splitPaneStore } from "../../state/splitPaneStore";
import { tabStore } from "../../state/tabStore";
import type { Tab } from "../../state/tabs";

/** Keeps the pane layout of a workspace in step with its tabs and with the selected tab. */
export function usePaneSync(workspaceId: string, isActive: boolean, tabs: Tab[]): void {
  const selectedTabId = tabStore((state) => state.selectedTabId);
  const activePaneId = splitPaneStore((state) => selectLayoutByWorkspaceId(state, workspaceId)?.activePaneId);
  const previousTabIdsRef = useRef<Set<string>>(new Set());
  const didSyncSelectionRef = useRef(false);

  useEffect(() => {
    const tabIds = new Set(tabs.map((tab) => tab.id));
    const previousTabIds = previousTabIdsRef.current;
    previousTabIdsRef.current = tabIds;

    for (const tabId of tabIds) {
      if (previousTabIds.has(tabId) || selectPaneForTab(splitPaneStore.getState(), workspaceId, tabId)) continue;
      splitPaneStore.getState().registerTabInPane(workspaceId, tabId);
    }
    for (const tabId of previousTabIds) {
      if (!tabIds.has(tabId)) splitPaneStore.getState().unregisterTabFromPane(workspaceId, tabId);
    }
  }, [workspaceId, tabs]);

  // A tab selected from outside the panes becomes the selected tab of its pane.
  useEffect(() => {
    if (!didSyncSelectionRef.current) {
      didSyncSelectionRef.current = true;
      return;
    }
    if (!isActive || !tabs.some((tab) => tab.id === selectedTabId)) return;

    const pane = selectPaneForTab(splitPaneStore.getState(), workspaceId, selectedTabId);
    if (pane && (pane.selectedTabId !== selectedTabId || pane.id !== activePaneId)) {
      splitPaneStore.getState().selectTab(workspaceId, pane.id, selectedTabId);
    }
  }, [selectedTabId, isActive, workspaceId, activePaneId, tabs]);
}
