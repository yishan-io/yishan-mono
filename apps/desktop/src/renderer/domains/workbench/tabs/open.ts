import { findExistingTab } from "./shared";
import type { OpenTabInput, WorkbenchTab, WorkbenchTabDataByKind } from "./types";
import type { TabStoreStateSlice } from "./types";

// ─── Tab-data builder (moved from features/workbench/tabs.ts) ──────────────────────────────

function getFileName(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  return normalized.split("/").pop() ?? path;
}

/** Builds one tab data payload from a tab-open input. */
export function buildTabDataByInput<T extends OpenTabInput>(input: T): WorkbenchTabDataByKind[T["kind"]] {
  if (input.kind === "diff") {
    // Diff content lives in the Git module (desktop6-adjust.md W6 task 16).
    return {
      path: input.path,
      source: input.diffSource,
      isTemporary: Boolean(input.temporary),
    } as WorkbenchTabDataByKind[T["kind"]];
  }

  return {
    url: input.url?.trim() || "",
  } as WorkbenchTabDataByKind[T["kind"]];
}

// ─── Tab state operations ─────────────────────────────────────────────────────

function isTemporaryTab(tab: WorkbenchTab): boolean {
  return tab.kind === "diff" && tab.data.isTemporary;
}

/**
 * Returns a reusable temporary tab of the same kind in the target workspace.
 * When restrictToTabIds is provided, only considers tabs in that set
 * (i.e. only reuse a temp tab that belongs to the active pane).
 */
function findTemporaryTab(
  tabs: WorkbenchTab[],
  workspaceId: string,
  restrictToTabIds?: string[],
  kind?: WorkbenchTab["kind"],
): WorkbenchTab | null {
  const restrictSet = restrictToTabIds ? new Set(restrictToTabIds) : null;
  for (const tab of tabs) {
    if (tab.workspaceId === workspaceId && isTemporaryTab(tab)) {
      if (kind && tab.kind !== kind) {
        continue;
      }
      if (!restrictSet || restrictSet.has(tab.id)) {
        return tab;
      }
    }
  }

  return null;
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
  if (input.kind === "diff") {
    return {
      id: tabId,
      workspaceId,
      title: `diff: ${getFileName(input.path)}`,
      pinned: false,
      kind: "diff",
      data: buildTabDataByInput(input),
    };
  }

  return {
    id: tabId,
    workspaceId,
    title: "Browser",
    pinned: false,
    kind: "browser",
    data: buildTabDataByInput(input),
  };
}

/** Opens or focuses a tab using workspace+path/title identity rules. */
export function openTabState(
  state: TabStoreStateSlice,
  input: OpenTabInput,
  nextTabId: string,
  options?: { activePaneTabIds?: string[]; selectedWorkspaceId?: string },
): Partial<TabStoreStateSlice> | null {
  const targetWorkspaceId = input.workspaceId ?? options?.selectedWorkspaceId ?? "";
  if (!targetWorkspaceId) {
    return null;
  }

  const existingTab = findExistingTab(state.tabs, input, targetWorkspaceId);
  if (existingTab) {
    if (input.kind === "diff" && existingTab.kind === "diff") {
      return selectWorkbenchTab(state, targetWorkspaceId, existingTab.id);
    }

    if (input.kind === "browser" && existingTab.kind === "browser") {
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

  if (input.kind === "diff" && input.temporary) {
    const existing = findTemporaryTab(state.tabs, targetWorkspaceId, options?.activePaneTabIds, input.kind);
    if (existing) {
      const replacement = createTabFromOpenInput(input, targetWorkspaceId, existing.id);
      return {
        tabs: state.tabs.map((tab) => (tab.id === existing.id ? replacement : tab)),
        ...selectWorkbenchTab(state, targetWorkspaceId, existing.id),
      };
    }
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
