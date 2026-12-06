// @vitest-environment jsdom

import { splitPaneStore } from "@renderer/app/tabs/state/splitPaneStore";
import { tabStore } from "@renderer/app/tabs/state/tabStore";
import { afterEach, describe, expect, it } from "vitest";
import { selectPaneTab } from "./paneActions";
import { resetTabFocusForTests, tabFocusApi } from "./tabFocus";

const initialTabStoreState = tabStore.getState();
const initialSplitPaneStoreState = splitPaneStore.getState();

function seedTabs(tabs: { id: string; kind: string }[]) {
  tabStore.setState(
    {
      ...tabStore.getState(),
      tabs: tabs.map(({ id, kind }) => ({ id, kind, workspaceId: "workspace-1", title: id, pinned: false })),
      selectedTabId: tabs[0]?.id ?? "",
      selectedTabIdByWorkspaceId: { "workspace-1": tabs[0]?.id ?? "" },
    },
    true,
  );
  for (const { id } of tabs) splitPaneStore.getState().placeTab("workspace-1", id, "root-pane");
}

afterEach(() => {
  tabStore.setState(initialTabStoreState, true);
  splitPaneStore.setState(initialSplitPaneStoreState, true);
  resetTabFocusForTests();
});

describe("selectPaneTab", () => {
  it("selects a terminal tab and asks it to take focus", () => {
    seedTabs([
      { id: "file-1", kind: "file" },
      { id: "terminal-1", kind: "terminal" },
    ]);

    selectPaneTab("workspace-1", "root-pane", "terminal-1");

    expect(tabStore.getState().selectedTabId).toBe("terminal-1");
    expect(tabFocusApi.get("terminal-1")).toEqual({ target: "terminal", kind: "auto" });
  });

  it("asks nothing of a tab whose kind has nothing to focus", () => {
    seedTabs([
      { id: "terminal-1", kind: "terminal" },
      { id: "file-1", kind: "file" },
    ]);

    selectPaneTab("workspace-1", "root-pane", "file-1");

    expect(tabStore.getState().selectedTabId).toBe("file-1");
    expect(tabFocusApi.get("file-1")).toBeUndefined();
  });
});
