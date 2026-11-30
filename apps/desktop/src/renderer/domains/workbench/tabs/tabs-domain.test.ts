import { describe, expect, it } from "vitest";
import {
  type TabStoreStateSlice,
  closeAllTabsState,
  closeOtherTabsState,
  closeTabState,
  openTabState,
  renameTabState,
  renameTabsForEntryRenameState,
  reorderTabState,
} from ".";

function createBaseState(): TabStoreStateSlice {
  return {
    tabs: [
      {
        id: "session-1",
        workspaceId: "workspace-1",
        title: "Untitled 1",
        pinned: false,
        kind: "browser",
        data: {
          url: "https://other.example",
        },
      },
      {
        id: "diff-1",
        workspaceId: "workspace-1",
        title: "a.ts",
        pinned: false,
        kind: "diff",
        data: {
          path: "src/a.ts",
          isTemporary: false,
        },
      },
      {
        id: "terminal-1",
        workspaceId: "workspace-2",
        title: "Terminal",
        pinned: false,
        kind: "terminal",
        data: {
          title: "Terminal",
        },
      },
    ],
    selectedTabId: "diff-1",
    selectedTabIdByWorkspaceId: {
      "workspace-1": "diff-1",
      "workspace-2": "terminal-1",
    },
  };
}

describe("tabs-domain open", () => {
  it("selects the existing diff tab when reopening the same path", () => {
    const state = createBaseState();
    const patch = openTabState(
      state,
      {
        kind: "diff" as const,
        path: "src/a.ts",
        changeKind: "modified" as const,
        additions: 0,
        deletions: 0,
      },
      "unused",
      { selectedWorkspaceId: "workspace-1" },
    );

    expect(patch).toBeTruthy();
    expect(patch?.selectedTabId).toBe("diff-1");
  });

  it("opens a browser tab and selects it", () => {
    const state = createBaseState();
    const patch = openTabState(
      state,
      {
        kind: "browser",
        url: "https://example.com",
      },
      "new-browser",
      { selectedWorkspaceId: "workspace-1" },
    );

    expect(patch).toBeTruthy();
    expect(patch?.selectedTabId).toBe("new-browser");
    const created = patch?.tabs?.find((tab) => tab.id === "new-browser");
    expect(created?.kind).toBe("browser");
  });

  it("reuses an existing temporary diff tab for single-click previews", () => {
    const state = createBaseState();
    const previewState: TabStoreStateSlice = {
      ...state,
      tabs: state.tabs.map((tab) =>
        tab.id === "diff-1" && tab.kind === "diff"
          ? {
              ...tab,
              data: {
                ...tab.data,
                isTemporary: true,
              },
            }
          : tab,
      ),
    };

    const patch = openTabState(
      previewState,
      {
        kind: "diff" as const,
        path: "src/b.ts",
        changeKind: "modified" as const,
        additions: 0,
        deletions: 0,
        temporary: true,
      },
      "new-diff",
      { selectedWorkspaceId: "workspace-1" },
    );

    expect(patch?.selectedTabId).toBe("diff-1");
    expect(patch?.tabs?.some((tab) => tab.id === "new-diff")).toBe(false);
    const previewTab = patch?.tabs?.find((tab) => tab.id === "diff-1");
    expect(previewTab?.title).toBe("diff: b.ts");
    expect(previewTab && previewTab.kind === "diff" ? previewTab.data.path : "").toBe("src/b.ts");
    expect(previewTab && previewTab.kind === "diff" ? previewTab.data.isTemporary : undefined).toBe(true);
  });

  it("opens explicit diff actions in a new persistent tab", () => {
    const state = createBaseState();
    const previewState: TabStoreStateSlice = {
      ...state,
      tabs: state.tabs.map((tab) =>
        tab.id === "diff-1" && tab.kind === "diff"
          ? {
              ...tab,
              data: {
                ...tab.data,
                isTemporary: true,
              },
            }
          : tab,
      ),
    };

    const patch = openTabState(
      previewState,
      {
        kind: "diff" as const,
        path: "src/b.ts",
        changeKind: "modified" as const,
        additions: 0,
        deletions: 0,
      },
      "new-diff",
      { selectedWorkspaceId: "workspace-1" },
    );

    expect(patch?.selectedTabId).toBe("new-diff");
    const createdTab = patch?.tabs?.find((tab) => tab.id === "new-diff");
    expect(createdTab && createdTab.kind === "diff" ? createdTab.data.isTemporary : undefined).toBe(false);
  });

  it("reuses a temporary tab only when it belongs to the active pane", () => {
    const state = createBaseState();
    // Two temp tabs: diff-1 is in "pane A", diff-2 is a temp tab in "pane B"
    const multiPaneState: TabStoreStateSlice = {
      ...state,
      tabs: [
        ...state.tabs.map((tab) =>
          tab.id === "diff-1" && tab.kind === "diff" ? { ...tab, data: { ...tab.data, isTemporary: true } } : tab,
        ),
        {
          id: "diff-2",
          workspaceId: "workspace-1",
          title: "b.ts",
          pinned: false,
          kind: "diff",
          data: {
            path: "src/b.ts",
            isTemporary: true,
          },
        },
      ],
    };

    // active pane contains diff-1 → reuse it
    const reusePatch = openTabState(
      multiPaneState,
      {
        kind: "diff" as const,
        path: "src/c.ts",
        changeKind: "modified" as const,
        additions: 0,
        deletions: 0,
        temporary: true,
      },
      "new-id",
      { activePaneTabIds: ["session-1", "diff-1"], selectedWorkspaceId: "workspace-1" },
    );
    expect(reusePatch?.selectedTabId).toBe("diff-1");
    expect(reusePatch?.tabs?.some((tab) => tab.id === "new-id")).toBe(false);
    const reusedTab = reusePatch?.tabs?.find((tab) => tab.id === "diff-1");
    expect(reusedTab && reusedTab.kind === "diff" ? reusedTab.data.path : "").toBe("src/c.ts");

    // active pane contains diff-2 but NOT diff-1 → reuse diff-2
    const reuseOtherPanePatch = openTabState(
      multiPaneState,
      {
        kind: "diff" as const,
        path: "src/d.ts",
        changeKind: "modified" as const,
        additions: 0,
        deletions: 0,
        temporary: true,
      },
      "new-id-2",
      { activePaneTabIds: ["session-1", "diff-2"], selectedWorkspaceId: "workspace-1" },
    );
    expect(reuseOtherPanePatch?.selectedTabId).toBe("diff-2");
    const reusedOtherTab = reuseOtherPanePatch?.tabs?.find((tab) => tab.id === "diff-2");
    expect(reusedOtherTab && reusedOtherTab.kind === "diff" ? reusedOtherTab.data.path : "").toBe("src/d.ts");

    // active pane has NO temp tabs → create a new one
    const createPatch = openTabState(
      multiPaneState,
      {
        kind: "diff" as const,
        path: "src/e.ts",
        changeKind: "modified" as const,
        additions: 0,
        deletions: 0,
        temporary: true,
      },
      "new-id-3",
      { activePaneTabIds: ["session-1"], selectedWorkspaceId: "workspace-1" },
    );
    expect(createPatch?.selectedTabId).toBe("new-id-3");
    expect(createPatch?.tabs?.some((tab) => tab.id === "new-id-3")).toBe(true);
  });

  it("falls back to global temp tab search when no active pane info is provided", () => {
    const state = createBaseState();
    // diff-1 is a temp tab
    const previewState: TabStoreStateSlice = {
      ...state,
      tabs: state.tabs.map((tab) =>
        tab.id === "diff-1" && tab.kind === "diff" ? { ...tab, data: { ...tab.data, isTemporary: true } } : tab,
      ),
    };

    const patch = openTabState(
      previewState,
      {
        kind: "diff" as const,
        path: "src/c.ts",
        changeKind: "modified" as const,
        additions: 0,
        deletions: 0,
        temporary: true,
      },
      "new-id",
      { selectedWorkspaceId: "workspace-1" },
    );
    expect(patch?.selectedTabId).toBe("diff-1");
  });
});

describe("tabs-domain close", () => {
  it("removes tab metadata on closeTabState", () => {
    const state = createBaseState();
    const patch = closeTabState(state, "diff-1");

    expect(patch).toBeTruthy();
    expect(patch?.tabs?.some((tab) => tab.id === "diff-1")).toBe(false);
  });

  it("selects the next tab when closing the selected tab", () => {
    const state: TabStoreStateSlice = {
      ...createBaseState(),
      tabs: [
        ...createBaseState().tabs,
        {
          id: "diff-2",
          workspaceId: "workspace-1",
          title: "b.ts",
          pinned: false,
          kind: "diff",
          data: {
            path: "src/b.ts",
            isTemporary: false,
          },
        },
      ],
    };

    const patch = closeTabState(state, "diff-1");

    expect(patch?.selectedTabId).toBe("diff-2");
    expect(patch?.selectedTabIdByWorkspaceId?.["workspace-1"]).toBe("diff-2");
  });

  it("selects the previous tab when closing the last selected tab", () => {
    const state: TabStoreStateSlice = {
      ...createBaseState(),
      selectedTabId: "diff-1",
      tabs: createBaseState().tabs.filter((tab) => tab.id !== "terminal-1"),
    };

    const patch = closeTabState(state, "diff-1");

    expect(patch?.selectedTabId).toBe("session-1");
    expect(patch?.selectedTabIdByWorkspaceId?.["workspace-1"]).toBe("session-1");
  });

  it("prefers preferredSelectedTabId when closing the selected tab", () => {
    const state: TabStoreStateSlice = {
      ...createBaseState(),
      selectedTabId: "diff-2",
      tabs: [
        ...createBaseState().tabs,
        {
          id: "diff-2",
          workspaceId: "workspace-1",
          title: "b.ts",
          pinned: false,
          kind: "diff",
          data: {
            path: "src/b.ts",
            isTemporary: false,
          },
        },
      ],
    };

    const patch = closeTabState(state, "diff-2", { preferredSelectedTabId: "session-1" });

    expect(patch?.selectedTabId).toBe("session-1");
    expect(patch?.selectedTabIdByWorkspaceId?.["workspace-1"]).toBe("session-1");
  });

  it("falls back to the neighbor rule when preferredSelectedTabId no longer exists", () => {
    const state: TabStoreStateSlice = {
      ...createBaseState(),
      selectedTabId: "diff-2",
      tabs: [
        ...createBaseState().tabs,
        {
          id: "diff-2",
          workspaceId: "workspace-1",
          title: "b.ts",
          pinned: false,
          kind: "diff",
          data: {
            path: "src/b.ts",
            isTemporary: false,
          },
        },
      ],
    };

    const patch = closeTabState(state, "diff-2", { preferredSelectedTabId: "ghost-tab" });

    expect(patch?.selectedTabId).toBe("diff-1");
    expect(patch?.selectedTabIdByWorkspaceId?.["workspace-1"]).toBe("diff-1");
  });

  it("ignores preferredSelectedTabId when the closed tab was not selected", () => {
    const state: TabStoreStateSlice = {
      ...createBaseState(),
      selectedTabId: "session-1",
      tabs: [
        ...createBaseState().tabs,
        {
          id: "diff-2",
          workspaceId: "workspace-1",
          title: "b.ts",
          pinned: false,
          kind: "diff",
          data: {
            path: "src/b.ts",
            isTemporary: false,
          },
        },
      ],
    };

    const patch = closeTabState(state, "diff-1", { preferredSelectedTabId: "diff-2" });

    expect(patch?.selectedTabId).toBe("session-1");
    expect(patch?.selectedTabIdByWorkspaceId?.["workspace-1"]).toBe("session-1");
  });

  it("keeps target and pinned tabs while removing siblings in closeOtherTabsState", () => {
    const state = createBaseState();
    const expanded: TabStoreStateSlice = {
      ...state,
      tabs: [
        ...state.tabs,
        {
          id: "pinned-1",
          workspaceId: "workspace-1",
          title: "Pinned",
          pinned: true,
          kind: "browser",
          data: {
            url: "https://example.com",
          },
        },
      ],
    };

    const patch = closeOtherTabsState(expanded, "session-1");

    expect(patch).toBeTruthy();
    expect(patch?.tabs?.some((tab) => tab.id === "diff-1")).toBe(false);
    expect(patch?.tabs?.some((tab) => tab.id === "session-1")).toBe(true);
    expect(patch?.tabs?.some((tab) => tab.id === "pinned-1")).toBe(true);
  });

  it("removes all unpinned workspace tabs and keeps pinned tabs in closeAllTabsState", () => {
    const state: TabStoreStateSlice = {
      ...createBaseState(),
      tabs: [
        ...createBaseState().tabs,
        {
          id: "pinned-1",
          workspaceId: "workspace-1",
          title: "Pinned",
          pinned: true,
          kind: "browser",
          data: {
            url: "https://example.com",
          },
        },
      ],
    };
    const patch = closeAllTabsState(state, "session-1");

    expect(patch).toBeTruthy();
    expect(patch?.tabs?.some((tab) => tab.id === "session-1")).toBe(false);
    expect(patch?.tabs?.some((tab) => tab.id === "diff-1")).toBe(false);
    expect(patch?.tabs?.some((tab) => tab.id === "pinned-1")).toBe(true);
    expect(patch?.selectedTabIdByWorkspaceId?.["workspace-1"]).toBe("pinned-1");
  });
});

describe("tabs-domain layout and session", () => {
  it("reorders tabs within same workspace and pin group", () => {
    const state = createBaseState();
    const expanded: TabStoreStateSlice = {
      ...state,
      tabs: [
        ...state.tabs,
        {
          id: "diff-2",
          workspaceId: "workspace-1",
          title: "b.ts",
          pinned: false,
          kind: "diff",
          data: {
            path: "src/b.ts",
            isTemporary: false,
          },
        },
      ],
    };

    const patch = reorderTabState(expanded, "diff-2", "session-1", "before");
    expect(patch).toBeTruthy();
    const tabs = patch?.tabs ?? [];
    const workspaceOneNonPinned = tabs
      .filter((tab) => tab.workspaceId === "workspace-1" && !tab.pinned)
      .map((tab) => tab.id);
    expect(workspaceOneNonPinned[0]).toBe("diff-2");
    expect(patch?.selectedTabId).toBe("diff-2");
  });

  it("renames a tab and returns updated tabs", () => {
    const state = createBaseState();
    const patch = renameTabState(state, "session-1", "New Title");

    expect(patch).toBeTruthy();
    const renamedTab = patch?.tabs?.find((tab) => tab.id === "session-1");
    expect(renamedTab?.title).toBe("New Title");
  });

  it("returns null when title is unchanged", () => {
    const state = createBaseState();
    const patch = renameTabState(state, "session-1", "Untitled 1");

    expect(patch).toBeNull();
  });

  it("returns null for non-existent tab id", () => {
    const state = createBaseState();
    const patch = renameTabState(state, "non-existent", "New Title");

    expect(patch).toBeNull();
  });

  it("does not modify other tabs when renaming one tab", () => {
    const state = createBaseState();
    const patch = renameTabState(state, "session-1", "Renamed");

    expect(patch).toBeTruthy();
    const unchanged = patch?.tabs?.find((tab) => tab.id === "diff-1");
    expect(unchanged?.title).toBe("a.ts");
  });

  it("renames one diff tab path and syncs title via entry-rename mapping", () => {
    const state = createBaseState();
    const patch = renameTabsForEntryRenameState(state, "workspace-1", "src/a.ts", "src/new-name.ts");

    expect(patch).toBeTruthy();
    const renamedTab = patch?.tabs?.find((tab) => tab.id === "diff-1");
    expect(renamedTab?.title).toBe("new-name.ts");
    expect(renamedTab && renamedTab.kind === "diff" ? renamedTab.data.path : undefined).toBe("src/new-name.ts");
  });

  it("leaves tabs of other kinds and other workspaces alone when a path is renamed", () => {
    const state = createBaseState();
    const expanded: TabStoreStateSlice = {
      ...state,
      tabs: [
        ...state.tabs,
        {
          id: "diff-other-workspace",
          workspaceId: "workspace-2",
          title: "a.ts",
          pinned: false,
          kind: "diff",
          data: { path: "src/a.ts", isTemporary: false },
        },
        { id: "file-tab", workspaceId: "workspace-1", title: "a.ts", pinned: false, kind: "file", data: {} },
      ],
    };

    const patch = renameTabsForEntryRenameState(expanded, "workspace-1", "src/a.ts", "src/b.ts");

    const renamed = patch?.tabs?.find((tab) => tab.id === "diff-1");
    expect(renamed && renamed.kind === "diff" ? renamed.data.path : undefined).toBe("src/b.ts");
    expect(patch?.tabs?.find((tab) => tab.id === "file-tab")?.title).toBe("a.ts");
    const other = patch?.tabs?.find((tab) => tab.id === "diff-other-workspace");
    expect(other && other.kind === "diff" ? other.data.path : undefined).toBe("src/a.ts");
  });
});
