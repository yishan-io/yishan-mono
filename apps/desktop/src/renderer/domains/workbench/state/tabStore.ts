import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import type { WorkbenchTab } from "../tabs";
import {
  closeAllTabsState,
  closeOtherTabsState,
  closeTabState,
  reorderTabState,
  toggleTabPinnedState,
} from "../tabs/index";
import { resolveSelectedTabIdForWorkspace } from "../tabs/selection";

export type CloseTabOptions = {
  /** Tab to select when the closed tab was the selected one (e.g. the remaining pane's selection). */
  preferredSelectedTabId?: string;
};

export type TabStoreState = {
  tabs: WorkbenchTab[];
  selectedTabId: string;
  selectedTabIdByWorkspaceId: Record<string, string>;
  /** Returns workspace tabs sorted with pinned entries first. */
  getWorkspaceTabs: (workspaceId: string) => WorkbenchTab[];
  /** Resolves and applies the correct selectedTabId for the given workspace. */
  resolveTabForWorkspace: (workspaceId: string) => void;
  selectTab: (tabId: string) => void;
  retainWorkspaceTabs: (workspaceIds: string[], activeWorkspaceId: string) => string[];
  /**
   * Adds a tab that follows a Domain session (app/workbench/tabSessionSync); it becomes its
   * workspace's selected tab only when that workspace has none yet.
   */
  addTab: (tab: WorkbenchTab) => void;
  /** Updates what the tab bar shows for a session-following tab: its title, icon, and modified / preview marks. */
  setTabProjection: (
    tabId: string,
    projection: { title: string; icon?: string; modified?: boolean; preview?: boolean },
  ) => void;
  closeTab: (tabId: string, options?: CloseTabOptions) => void;
  closeOtherTabs: (tabId: string) => void;
  closeAllTabs: (tabId: string) => void;
  toggleTabPinned: (tabId: string) => void;
  reorderTab: (draggedTabId: string, targetTabId: string, position: "before" | "after") => void;
};

/** Stores all tab state and tab actions. */
export const tabStore = create<TabStoreState>()(
  immer((set, get) => {
    return {
      tabs: [],
      selectedTabId: "",
      selectedTabIdByWorkspaceId: {},
      getWorkspaceTabs: (workspaceId) => {
        return get()
          .tabs.filter((tab: WorkbenchTab) => tab.workspaceId === workspaceId)
          .sort((leftTab: WorkbenchTab, rightTab: WorkbenchTab) => {
            if (leftTab.pinned === rightTab.pinned) {
              return 0;
            }
            return leftTab.pinned ? -1 : 1;
          });
      },
      resolveTabForWorkspace: (workspaceId) => {
        set((state) => ({
          selectedTabId: resolveSelectedTabIdForWorkspace({
            workspaceId,
            tabs: state.tabs ?? [],
            selectedTabIdByWorkspaceId: state.selectedTabIdByWorkspaceId ?? {},
          }),
        }));
      },
      selectTab: (tabId) => {
        set((state) => {
          const tabs = state.tabs ?? [];
          const selectedTabIdByWorkspaceId = state.selectedTabIdByWorkspaceId ?? {};
          const nextTab = tabs.find((tab: WorkbenchTab) => tab.id === tabId);
          if (!nextTab) {
            return { selectedTabId: tabId };
          }

          return {
            selectedTabId: tabId,
            selectedTabIdByWorkspaceId: {
              ...selectedTabIdByWorkspaceId,
              [nextTab.workspaceId]: tabId,
            },
          };
        });
      },
      retainWorkspaceTabs: (workspaceIds, activeWorkspaceId) => {
        const workspaceIdSet = new Set(workspaceIds);
        const previous = get();
        const previousTabs = previous.tabs ?? [];
        const removedTabIds = previousTabs
          .filter((tab: WorkbenchTab) => !workspaceIdSet.has(tab.workspaceId))
          .map((tab: WorkbenchTab) => tab.id);

        // The active workspace id is supplied by the owning Command (the Store
        // Action never reads navigation state).
        const selectedWorkspaceId = activeWorkspaceId;

        set((state) => {
          const currentTabs = state.tabs ?? [];
          const currentSelectedByWorkspaceId = state.selectedTabIdByWorkspaceId ?? {};
          const nextTabs = currentTabs.filter((tab: WorkbenchTab) => workspaceIdSet.has(tab.workspaceId));
          const nextTabIdSet = new Set(nextTabs.map((tab: WorkbenchTab) => tab.id));
          const nextSelectedTabIdByWorkspaceId = Object.fromEntries(
            Object.entries(currentSelectedByWorkspaceId).filter(
              ([workspaceId, tabId]) => workspaceIdSet.has(workspaceId) && nextTabIdSet.has(tabId),
            ),
          ) as Record<string, string>;

          return {
            tabs: nextTabs,
            selectedTabIdByWorkspaceId: nextSelectedTabIdByWorkspaceId,
            selectedTabId: resolveSelectedTabIdForWorkspace({
              workspaceId: selectedWorkspaceId,
              tabs: nextTabs,
              selectedTabIdByWorkspaceId: nextSelectedTabIdByWorkspaceId,
            }),
          };
        });

        return removedTabIds;
      },
      addTab: (tab) => {
        set((state) => {
          if (state.tabs.some((existing) => existing.id === tab.id)) return;
          state.tabs.push(tab);
          state.selectedTabIdByWorkspaceId[tab.workspaceId] ||= tab.id;
        });
      },
      setTabProjection: (tabId, projection) => {
        set((state) => {
          const tab = state.tabs.find((item) => item.id === tabId);
          if (!tab) return;
          if (tab.title !== projection.title) tab.title = projection.title;
          if (tab.modified !== projection.modified) tab.modified = projection.modified;
          if (tab.preview !== projection.preview) tab.preview = projection.preview;
          if (tab.icon !== projection.icon) tab.icon = projection.icon;
        });
      },
      closeTab: (tabId, options) => {
        set((state) => closeTabState(state, tabId, options) ?? state);
      },
      closeOtherTabs: (tabId) => {
        set((state) => closeOtherTabsState(state, tabId) ?? state);
      },
      closeAllTabs: (tabId) => {
        set((state) => closeAllTabsState(state, tabId) ?? state);
      },
      toggleTabPinned: (tabId) => {
        set((state) => toggleTabPinnedState(state, tabId));
      },
      reorderTab: (draggedTabId, targetTabId, position) => {
        set((state) => reorderTabState(state, draggedTabId, targetTabId, position) ?? state);
      },
    };
  }),
);
