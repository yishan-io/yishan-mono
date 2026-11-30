import { findExistingTab } from "./shared";
import type { OpenTabInput, WorkbenchTab, WorkbenchTabDataByKind } from "./types";
import type { TabStoreStateSlice } from "./types";

/** Builds one tab data payload from a tab-open input. */
export function buildTabDataByInput(input: OpenTabInput): WorkbenchTabDataByKind["browser"] {
  return {
    url: input.url?.trim() || "",
  };
}

/** Returns one state patch that selects one tab in one workspace. */
function selectWorkbenchTab(
  state: TabStoreStateSlice,
  workspaceId: string,
  tabId: string,
): Partial<TabStoreStateSlice> {
  return {
    selectedTabId: tabId,
    selectedTabIdByWorkspaceId: {
      ...state.selectedTabIdByWorkspaceId,
      [workspaceId]: tabId,
    },
  };
}

/** Builds a new tab entity from a tab-open payload. */
function createTabFromOpenInput(input: OpenTabInput, workspaceId: string, tabId: string): WorkbenchTab {
  return {
    id: tabId,
    workspaceId,
    title: "Browser",
    pinned: false,
    kind: "browser",
    data: buildTabDataByInput(input),
  };
}

/** Opens or focuses a tab using workspace+url identity rules. */
export function openTabState(
  state: TabStoreStateSlice,
  input: OpenTabInput,
  nextTabId: string,
  options?: { selectedWorkspaceId?: string },
): Partial<TabStoreStateSlice> | null {
  const targetWorkspaceId = input.workspaceId ?? options?.selectedWorkspaceId ?? "";
  if (!targetWorkspaceId) {
    return null;
  }

  const existingTab = findExistingTab(state.tabs, input, targetWorkspaceId);
  if (existingTab) {
    if (existingTab.kind === "browser") {
      const nextUrl = input.url?.trim();
      if (!nextUrl || nextUrl === existingTab.data.url) {
        return selectWorkbenchTab(state, targetWorkspaceId, existingTab.id);
      }

      return {
        tabs: state.tabs.map((tab) =>
          tab.id === existingTab.id && tab.kind === "browser"
            ? {
                ...tab,
                data: {
                  ...tab.data,
                  url: nextUrl,
                },
              }
            : tab,
        ),
        ...selectWorkbenchTab(state, targetWorkspaceId, existingTab.id),
      };
    }

    return selectWorkbenchTab(state, targetWorkspaceId, existingTab.id);
  }

  const nextTab = createTabFromOpenInput(input, targetWorkspaceId, nextTabId);
  return {
    tabs: [...state.tabs, nextTab],
    selectedTabId: nextTabId,
    selectedTabIdByWorkspaceId: {
      ...state.selectedTabIdByWorkspaceId,
      [targetWorkspaceId]: nextTabId,
    },
  };
}
