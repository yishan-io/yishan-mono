// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { splitPaneStore } from "../../state/splitPaneStore";
import { tabStore } from "../../state/tabStore";
import { WorkspaceSplitPane } from "./WorkspaceSplitPaneView";

vi.mock("./pane/SplitPaneContainer", () => ({
  SplitPaneContainer: ({
    renderPane,
  }: { renderPane: (pane: { id: string; tabIds: string[]; selectedTabId: string }) => ReactNode }) =>
    renderPane({ id: "root-pane", tabIds: ["tab-1"], selectedTabId: "tab-1" }),
}));

vi.mock("./pane/SplitPaneGroup", () => ({
  SplitPaneGroup: (props: {
    onCloseTab: (tabId: string) => void;
    onCloseOtherTabs?: (tabId: string) => void;
    onCloseAllTabs?: (tabId: string) => void;
    getTabIcon?: (tab: { id: string }) => ReactNode;
  }) => (
    <>
      <output data-testid="tab-icon">{props.getTabIcon?.({ id: "tab-1" })}</output>
      <button type="button" onClick={() => props.onCloseTab("tab-1")}>
        Close
      </button>
      <button type="button" onClick={() => props.onCloseOtherTabs?.("tab-1")}>
        Close Others
      </button>
      <button type="button" onClick={() => props.onCloseAllTabs?.("tab-1")}>
        Close All
      </button>
    </>
  ),
}));

vi.mock("./WorkspaceTabSurfaceLayer", () => ({ WorkspaceTabSurfaceLayer: () => null }));
vi.mock("./useOpenTabAutoRefresh", () => ({ useOpenTabAutoRefresh: () => undefined }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const initialSplitPaneState = splitPaneStore.getState();
const initialTabStoreState = tabStore.getState();

afterEach(() => {
  cleanup();
  splitPaneStore.setState(initialSplitPaneState, true);
  tabStore.setState(initialTabStoreState, true);
});

describe("WorkspaceSplitPane close wiring", () => {
  it("renders the progressing spinner for a running agent-chat tab", () => {
    splitPaneStore.setState({
      layoutByWorkspaceId: {
        "workspace-1": {
          root: { kind: "leaf", id: "root-pane", tabIds: ["tab-1"], selectedTabId: "tab-1" },
          activePaneId: "root-pane",
        },
      },
    });

    render(
      <WorkspaceSplitPane
        workspaceId="workspace-1"
        isActive
        workspaceTabs={[
          {
            id: "tab-1",
            workspaceId: "workspace-1",
            title: "Pi chat",
            pinned: false,
            kind: "agent-chat",
            data: {},
          },
        ]}
        worktreePath="/tmp/workspace"
        tabFileCommands={{
          openTerminal: vi.fn(),
          openAgentChat: vi.fn(),
          renameAgentChat: vi.fn(),
          createNewWhiteboard: vi.fn(),
          renameEntry: vi.fn(),
        }}
        openTabRefreshCommands={{
          readFile: vi.fn(),
          readDiff: vi.fn(),
          readCommitDiff: vi.fn(),
          readBranchComparisonDiff: vi.fn(),
          refreshFileTabFromDisk: vi.fn(),
          refreshDiffTabContent: vi.fn(),
        }}
        agentChatTabIsRunningByTabId={{ "tab-1": true }}
        lastUsedExternalAppId={undefined}
        renderTabContent={() => null}
        isKeptMounted={() => false}
        renderKeptMountedSurface={() => null}
        closeTabWithCleanup={vi.fn()}
        closeOtherTabsWithCleanup={vi.fn()}
        closeAllTabsWithCleanup={vi.fn()}
      />,
    );

    expect(screen.getByTestId("tab-icon").querySelector('[data-testid="cli-spinner"]')).not.toBeNull();
  });

  it("routes tab-bar close actions to the App cleanup commands", () => {
    const closeTabWithCleanup = vi.fn();
    const closeOtherTabsWithCleanup = vi.fn();
    const closeAllTabsWithCleanup = vi.fn();
    splitPaneStore.setState({
      layoutByWorkspaceId: {
        "workspace-1": {
          root: { kind: "leaf", id: "root-pane", tabIds: ["tab-1"], selectedTabId: "tab-1" },
          activePaneId: "root-pane",
        },
      },
    });
    tabStore.setState({ selectedTabId: "tab-1" });

    render(
      <WorkspaceSplitPane
        workspaceId="workspace-1"
        isActive
        workspaceTabs={[
          { id: "tab-1", workspaceId: "workspace-1", title: "Tab", pinned: false, kind: "browser", data: { url: "" } },
        ]}
        worktreePath="/tmp/workspace"
        tabFileCommands={{
          openTerminal: vi.fn(),
          openAgentChat: vi.fn(),
          renameAgentChat: vi.fn(),
          createNewWhiteboard: vi.fn(),
          renameEntry: vi.fn(),
        }}
        openTabRefreshCommands={{
          readFile: vi.fn(),
          readDiff: vi.fn(),
          readCommitDiff: vi.fn(),
          readBranchComparisonDiff: vi.fn(),
          refreshFileTabFromDisk: vi.fn(),
          refreshDiffTabContent: vi.fn(),
        }}
        agentChatTabIsRunningByTabId={{}}
        lastUsedExternalAppId={undefined}
        renderTabContent={() => null}
        isKeptMounted={() => false}
        renderKeptMountedSurface={() => null}
        closeTabWithCleanup={closeTabWithCleanup}
        closeOtherTabsWithCleanup={closeOtherTabsWithCleanup}
        closeAllTabsWithCleanup={closeAllTabsWithCleanup}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Close Others" }));
    fireEvent.click(screen.getByRole("button", { name: "Close All" }));

    expect(closeTabWithCleanup).toHaveBeenCalledWith("tab-1", undefined);
    expect(closeOtherTabsWithCleanup).toHaveBeenCalledWith("tab-1");
    expect(closeAllTabsWithCleanup).toHaveBeenCalledWith("tab-1");
  });
});
