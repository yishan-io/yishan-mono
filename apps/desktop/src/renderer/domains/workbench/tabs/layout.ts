import type { WorkbenchTab } from "./types";
import type { TabStoreStateSlice } from "./types";

function remapPathByRename(path: string, fromPath: string, toPath: string): string | null {
  if (path === fromPath) {
    return toPath;
  }
  const prefix = `${fromPath}/`;
  if (!path.startsWith(prefix)) {
    return null;
  }
  return `${toPath}/${path.slice(prefix.length)}`;
}

function clearTemporaryOnPin(tab: WorkbenchTab): WorkbenchTab {
  if (tab.kind === "diff" && tab.data.isTemporary) {
    return { ...tab, pinned: true, data: { ...tab.data, isTemporary: false } };
  }
  return { ...tab, pinned: !tab.pinned };
}

/** Promotes one temporary diff tab to permanent (non-temporary) state. No-op if not temporary. */
export function promoteTemporaryTabState(state: TabStoreStateSlice, tabId: string): Partial<TabStoreStateSlice> | null {
  const tab = state.tabs.find((t) => t.id === tabId);
  if (!tab || tab.kind !== "diff" || !tab.data.isTemporary) return null;
  return {
    tabs: state.tabs.map(
      (t): WorkbenchTab =>
        t.id === tabId && t.kind === "diff" ? { ...t, data: { ...t.data, isTemporary: false } } : t,
    ),
  };
}

/** Toggles pinned state for one tab id. */
export function toggleTabPinnedState(state: TabStoreStateSlice, tabId: string): Partial<TabStoreStateSlice> {
  return {
    tabs: state.tabs.map((tab) => (tab.id === tabId ? clearTemporaryOnPin(tab) : tab)),
  };
}

/** Renames one tab id while preserving all other tab fields. */
export function renameTabState(
  state: TabStoreStateSlice,
  tabId: string,
  title: string,
): Partial<TabStoreStateSlice> | null {
  const targetTab = state.tabs.find((tab) => tab.id === tabId);
  if (!targetTab || targetTab.title === title) {
    return null;
  }

  return { tabs: state.tabs.map((tab) => (tab.id === tabId ? { ...tab, title } : tab)) };
}

/** Applies one file-tree rename to the open diff tabs of one workspace (file tabs follow their sessions). */
export function renameTabsForEntryRenameState(
  state: TabStoreStateSlice,
  workspaceId: string,
  fromPath: string,
  toPath: string,
): Partial<TabStoreStateSlice> | null {
  if (!workspaceId || !fromPath || !toPath || fromPath === toPath) {
    return null;
  }

  let didChange = false;
  const tabs = state.tabs.map((tab) => {
    if (tab.workspaceId !== workspaceId || tab.kind !== "diff") {
      return tab;
    }
    const remappedPath = remapPathByRename(tab.data.path, fromPath, toPath);
    if (!remappedPath || remappedPath === tab.data.path) {
      return tab;
    }
    didChange = true;
    const title = remappedPath.split("/").filter(Boolean).at(-1) ?? remappedPath;
    return { ...tab, title, data: { ...tab.data, path: remappedPath } };
  });

  return didChange ? { tabs } : null;
}

/** Reorders tabs inside one workspace and pin-group while preserving global list shape. */
export function reorderTabState(
  state: TabStoreStateSlice,
  draggedTabId: string,
  targetTabId: string,
  position: "before" | "after",
): Partial<TabStoreStateSlice> | null {
  if (draggedTabId === targetTabId) {
    return null;
  }

  const draggedTab = state.tabs.find((tab) => tab.id === draggedTabId);
  const targetTab = state.tabs.find((tab) => tab.id === targetTabId);
  if (!draggedTab || !targetTab) {
    return null;
  }

  if (draggedTab.workspaceId !== targetTab.workspaceId || draggedTab.pinned !== targetTab.pinned) {
    return null;
  }

  const scopedTabs = state.tabs.filter(
    (tab) => tab.workspaceId === draggedTab.workspaceId && tab.pinned === draggedTab.pinned,
  );
  const tabsWithoutDragged = scopedTabs.filter((tab) => tab.id !== draggedTabId);
  const targetIndex = tabsWithoutDragged.findIndex((tab) => tab.id === targetTabId);
  if (targetIndex < 0) {
    return null;
  }

  const insertAt = position === "before" ? targetIndex : targetIndex + 1;
  const reorderedScopedTabs = [...tabsWithoutDragged];
  reorderedScopedTabs.splice(insertAt, 0, draggedTab);

  let scopedTabCursor = 0;
  return {
    tabs: state.tabs.map((tab) => {
      const inScope = tab.workspaceId === draggedTab.workspaceId && tab.pinned === draggedTab.pinned;
      if (!inScope) {
        return tab;
      }

      const nextTab = reorderedScopedTabs[scopedTabCursor];
      scopedTabCursor += 1;
      return nextTab ?? tab;
    }),
    selectedTabId: draggedTabId,
    selectedTabIdByWorkspaceId: {
      ...state.selectedTabIdByWorkspaceId,
      [draggedTab.workspaceId]: draggedTabId,
    },
  };
}
