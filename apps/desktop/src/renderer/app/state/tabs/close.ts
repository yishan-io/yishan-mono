import type { TabStoreStateSlice } from "./types";

/** Closes one tab and updates selected-tab pointers and per-tab metadata maps. */
export function closeTabState(
  state: TabStoreStateSlice,
  tabId: string,
  options?: { preferredSelectedTabId?: string },
): Partial<TabStoreStateSlice> | null {
  const currentTab = state.tabs.find((tab) => tab.id === tabId);
  if (!currentTab) {
    return null;
  }

  const workspaceTabs = state.tabs.filter((tab) => tab.workspaceId === currentTab.workspaceId);
  const remainingWorkspaceTabs = workspaceTabs.filter((tab) => tab.id !== tabId);
  const closedIndex = workspaceTabs.findIndex((tab) => tab.id === tabId);
  // Prefer the caller-provided tab (e.g. the remaining pane's selected tab)
  // over the workspace-wide neighbor when the closed tab was selected.
  const preferredSelectedTabId = options?.preferredSelectedTabId ?? "";
  const preferredStillExists =
    preferredSelectedTabId !== "" && remainingWorkspaceTabs.some((tab) => tab.id === preferredSelectedTabId);
  const nextSelectedTabId =
    state.selectedTabId === tabId
      ? preferredStillExists
        ? preferredSelectedTabId
        : (remainingWorkspaceTabs[closedIndex]?.id ?? remainingWorkspaceTabs[closedIndex - 1]?.id ?? "")
      : state.selectedTabId;

  return {
    tabs: state.tabs.filter((tab) => tab.id !== tabId),
    selectedTabId: nextSelectedTabId,
    selectedTabIdByWorkspaceId: {
      ...state.selectedTabIdByWorkspaceId,
      [currentTab.workspaceId]: nextSelectedTabId,
    },
  };
}

/** Closes all unpinned sibling tabs in the same workspace and keeps one tab focused. */
export function closeOtherTabsState(state: TabStoreStateSlice, tabId: string): Partial<TabStoreStateSlice> | null {
  const currentTab = state.tabs.find((tab) => tab.id === tabId);
  if (!currentTab) {
    return null;
  }

  const tabs = state.tabs.filter((tab) => tab.workspaceId !== currentTab.workspaceId || tab.id === tabId || tab.pinned);

  return {
    tabs,
    selectedTabId: tabId,
    selectedTabIdByWorkspaceId: {
      ...state.selectedTabIdByWorkspaceId,
      [currentTab.workspaceId]: tabId,
    },
  };
}

/** Closes all unpinned tabs for a workspace and selects the nearest pinned tab when needed. */
export function closeAllTabsState(state: TabStoreStateSlice, tabId: string): Partial<TabStoreStateSlice> | null {
  const currentTab = state.tabs.find((tab) => tab.id === tabId);
  if (!currentTab) {
    return null;
  }

  const tabs = state.tabs.filter((tab) => tab.workspaceId !== currentTab.workspaceId || tab.pinned);
  const selectedTabBelongsToWorkspace = state.tabs.some(
    (tab) => tab.id === state.selectedTabId && tab.workspaceId === currentTab.workspaceId,
  );
  const nextSelectedTabId = selectedTabBelongsToWorkspace
    ? (tabs.find((tab) => tab.workspaceId === currentTab.workspaceId)?.id ?? "")
    : state.selectedTabId;

  return {
    tabs,
    selectedTabId: nextSelectedTabId,
    selectedTabIdByWorkspaceId: {
      ...state.selectedTabIdByWorkspaceId,
      [currentTab.workspaceId]: nextSelectedTabId,
    },
  };
}
