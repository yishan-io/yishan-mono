// @vitest-environment jsdom

import { splitPaneStore } from "@renderer/app/tabs/state/splitPaneStore";
import { tabStore } from "@renderer/app/tabs/state/tabStore";
import { afterEach, describe, expect, it } from "vitest";
import { tabsApi } from "./tabsApi";

const initialTabStoreState = tabStore.getState();
const initialSplitPaneStoreState = splitPaneStore.getState();

const tab = (id: string, kind: "agent-chat" | "agent-subagent" = "agent-chat") => ({
  id,
  workspaceId: "workspace-1",
  title: id,
  pinned: false,
  kind,
});

function seedTabs(ids: string[], childId = "child") {
  tabStore.setState(
    {
      ...tabStore.getState(),
      tabs: ids.map((id) => tab(id, id === childId ? "agent-subagent" : "agent-chat")),
      selectedTabId: "parent",
      selectedTabIdByWorkspaceId: { "workspace-1": "parent" },
    },
    true,
  );
}

afterEach(() => {
  tabStore.setState(initialTabStoreState, true);
  splitPaneStore.setState(initialSplitPaneStoreState, true);
});

describe("tabsApi.openInOppositePane", () => {
  it("puts a tab that is in no pane into a new right split beside its parent", () => {
    seedTabs(["parent", "sibling", "child"]);
    splitPaneStore.getState().registerTabInPane("workspace-1", "parent", "root-pane");
    splitPaneStore.getState().registerTabInPane("workspace-1", "sibling", "root-pane");
    splitPaneStore.getState().selectTab("workspace-1", "root-pane", "parent");

    tabsApi.openInOppositePane("child", "parent");

    const panes = splitPaneStore.getState().getAllPanes("workspace-1");
    const childPane = panes.find((pane) => pane.tabIds.includes("child"));
    expect(panes).toHaveLength(2);
    expect(panes.find((pane) => pane.id === "root-pane")).toMatchObject({
      tabIds: ["parent", "sibling"],
      selectedTabId: "parent",
    });
    expect(childPane).toMatchObject({ selectedTabId: "child" });
    expect(tabStore.getState().selectedTabId).toBe("child");
    expect(splitPaneStore.getState().getActivePane("workspace-1")?.id).toBe(childPane?.id);
  });

  it("reuses the existing opposite pane", () => {
    seedTabs(["parent", "opposite", "child"]);
    splitPaneStore.setState({
      layoutByWorkspaceId: {
        "workspace-1": {
          root: {
            kind: "branch",
            id: "branch-root",
            direction: "horizontal",
            ratio: 0.5,
            first: { kind: "leaf", id: "root-pane", tabIds: ["parent"], selectedTabId: "parent" },
            second: { kind: "leaf", id: "opposite-pane", tabIds: ["opposite"], selectedTabId: "opposite" },
          },
          activePaneId: "root-pane",
        },
      },
    });

    tabsApi.openInOppositePane("child", "parent");

    const panes = splitPaneStore.getState().getAllPanes("workspace-1");
    expect(panes).toHaveLength(2);
    expect(panes.find((pane) => pane.id === "root-pane")).toMatchObject({ tabIds: ["parent"] });
    expect(panes.find((pane) => pane.id === "opposite-pane")).toMatchObject({
      tabIds: ["opposite", "child"],
      selectedTabId: "child",
    });
    expect(splitPaneStore.getState().getActivePane("workspace-1")?.id).toBe("opposite-pane");
  });

  it("moves a tab that shares its parent's pane into a right split", () => {
    seedTabs(["parent", "child"]);
    splitPaneStore.getState().registerTabInPane("workspace-1", "parent", "root-pane");
    splitPaneStore.getState().registerTabInPane("workspace-1", "child", "root-pane");
    splitPaneStore.getState().selectTab("workspace-1", "root-pane", "parent");

    tabsApi.openInOppositePane("child", "parent");

    const panes = splitPaneStore.getState().getAllPanes("workspace-1");
    const childPane = panes.find((pane) => pane.tabIds.includes("child"));
    expect(panes.find((pane) => pane.id === "root-pane")).toMatchObject({
      tabIds: ["parent"],
      selectedTabId: "parent",
    });
    expect(childPane).toMatchObject({ selectedTabId: "child" });
    expect(splitPaneStore.getState().getActivePane("workspace-1")?.id).toBe(childPane?.id);
  });

  it("does nothing while one of the tabs does not exist", () => {
    seedTabs(["parent"]);
    splitPaneStore.getState().registerTabInPane("workspace-1", "parent", "root-pane");

    tabsApi.openInOppositePane("missing", "parent");

    expect(splitPaneStore.getState().getAllPanes("workspace-1")).toHaveLength(1);
    expect(tabStore.getState().selectedTabId).toBe("parent");
  });

  it("puts the tab beside the tab shown in the active pane when no tab is named", () => {
    seedTabs(["parent", "child"]);
    splitPaneStore.getState().registerTabInPane("workspace-1", "parent", "root-pane");
    splitPaneStore.getState().selectTab("workspace-1", "root-pane", "parent");

    tabsApi.openInOppositePane("child");

    const panes = splitPaneStore.getState().getAllPanes("workspace-1");
    expect(panes).toHaveLength(2);
    expect(panes.find((pane) => pane.tabIds.includes("child"))?.id).not.toBe("root-pane");
  });

  it("does nothing when no tab is named and the active pane shows none", () => {
    seedTabs(["child"]);

    tabsApi.openInOppositePane("child");

    expect(splitPaneStore.getState().getAllPanes("workspace-1")).toHaveLength(0);
  });
});

describe("tabsApi.getSelectedTab", () => {
  it("returns the same object until the selected tab changes", () => {
    seedTabs(["parent", "other"]);
    const first = tabsApi.getSelectedTab();
    expect(first).toEqual({ kind: "agent-chat", key: "parent", workspaceId: "workspace-1" });

    tabStore.setState({ tabs: [...tabStore.getState().tabs, tab("third")] });
    expect(tabsApi.getSelectedTab()).toBe(first);

    tabStore.setState({ selectedTabId: "other" });
    expect(tabsApi.getSelectedTab()).toEqual({ kind: "agent-chat", key: "other", workspaceId: "workspace-1" });
  });

  it("is undefined while no tab is selected", () => {
    seedTabs(["parent"]);
    tabStore.setState({ selectedTabId: "" });
    expect(tabsApi.getSelectedTab()).toBeUndefined();
  });
});
