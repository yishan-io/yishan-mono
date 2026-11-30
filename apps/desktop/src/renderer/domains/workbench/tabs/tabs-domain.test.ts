import { describe, expect, it } from "vitest";
import {
  type TabStoreStateSlice,
  closeAllTabsState,
  closeOtherTabsState,
  closeTabState,
  openTabState,
  renameTabState,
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
        data: {},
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

  it("selects the existing browser tab when reopening the same url", () => {
    const state = createBaseState();
    const patch = openTabState(state, { kind: "browser", url: "https://other.example" }, "unused", {
      selectedWorkspaceId: "workspace-1",
    });

    expect(patch?.selectedTabId).toBe("session-1");
    expect(patch?.tabs).toBeUndefined();
  });

  it("opens a second browser tab for the same url when reuse is off", () => {
    const state = createBaseState();
    const patch = openTabState(
      state,
      { kind: "browser", url: "https://other.example", reuseExisting: false },
      "second",
      { selectedWorkspaceId: "workspace-1" },
    );

    expect(patch?.selectedTabId).toBe("second");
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
          data: {},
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
          data: {},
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
          data: {},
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
          data: {},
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
          data: {},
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
});
