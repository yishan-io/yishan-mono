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
    onTogglePinTab?: (tabId: string) => void;
    onPromoteTemporaryTab?: (tabId: string) => void;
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
      <button type="button" onClick={() => props.onTogglePinTab?.("tab-1")}>
        Pin
      </button>
      <button type="button" onClick={() => props.onPromoteTemporaryTab?.("tab-1")}>
        Keep open
      </button>
    </>
  ),
}));

const commandMocks = vi.hoisted(() => ({
  closeTabWithCleanup: vi.fn(),
  closeOtherTabsWithCleanup: vi.fn(),
  closeAllTabsWithCleanup: vi.fn(),
  promoteTabWithCleanup: vi.fn(),
}));

vi.mock("../../commands/tabCloseHandler", () => commandMocks);
vi.mock("./paneTabCommands", () => ({ paneTabCommands: {} }));
vi.mock("../../registry/tabKinds", () => ({
  findTabKind: (kind: string) =>
    kind === "agent-chat" ? { kind, renderIcon: () => <span data-testid="cli-spinner" /> } : undefined,
}));
vi.mock("./WorkspaceTabSurfaceLayer", () => ({ WorkspaceTabSurfaceLayer: () => null }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const initialSplitPaneState = splitPaneStore.getState();
const initialTabStoreState = tabStore.getState();

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  splitPaneStore.setState(initialSplitPaneState, true);
  tabStore.setState(initialTabStoreState, true);
});

describe("WorkspaceSplitPane close wiring", () => {
  it("renders the icon its tab kind defines", () => {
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
          },
        ]}
      />,
    );

    expect(screen.getByTestId("tab-icon").querySelector('[data-testid="cli-spinner"]')).not.toBeNull();
  });

  it("routes tab-bar close actions to the App cleanup commands", () => {
    const { closeTabWithCleanup, closeOtherTabsWithCleanup, closeAllTabsWithCleanup } = commandMocks;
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
        workspaceTabs={[{ id: "tab-1", workspaceId: "workspace-1", title: "Tab", pinned: false, kind: "browser" }]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Close Others" }));
    fireEvent.click(screen.getByRole("button", { name: "Close All" }));

    expect(closeTabWithCleanup).toHaveBeenCalledWith("tab-1");
    expect(closeOtherTabsWithCleanup).toHaveBeenCalledWith("tab-1");
    expect(closeAllTabsWithCleanup).toHaveBeenCalledWith("tab-1");
  });

  describe("preview tabs", () => {
    function renderWithTab(tab: { kind: "file"; preview?: boolean }) {
      const promoteTab = commandMocks.promoteTabWithCleanup;
      splitPaneStore.setState({
        layoutByWorkspaceId: {
          "workspace-1": {
            root: { kind: "leaf", id: "root-pane", tabIds: ["tab-1"], selectedTabId: "tab-1" },
            activePaneId: "root-pane",
          },
        },
      });
      const workspaceTabs = [
        {
          id: "tab-1",
          workspaceId: "workspace-1",
          title: "a.ts",
          pinned: false,
          kind: tab.kind,
          preview: tab.preview,
        },
      ];
      tabStore.setState({ tabs: workspaceTabs, selectedTabId: "tab-1" });
      render(<WorkspaceSplitPane workspaceId="workspace-1" isActive workspaceTabs={workspaceTabs} />);
      return promoteTab;
    }

    it("makes a preview tab permanent when it is kept open or pinned", () => {
      const promoteTab = renderWithTab({ kind: "file", preview: true });

      fireEvent.click(screen.getByRole("button", { name: "Keep open" }));
      expect(promoteTab).toHaveBeenCalledWith("tab-1");

      promoteTab.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Pin" }));
      expect(promoteTab).toHaveBeenCalledWith("tab-1");
      expect(tabStore.getState().tabs[0]?.pinned).toBe(true);
    });

    it("pins a permanent tab without promoting it", () => {
      const promoteTab = renderWithTab({ kind: "file" });

      fireEvent.click(screen.getByRole("button", { name: "Pin" }));

      expect(promoteTab).not.toHaveBeenCalled();
      expect(tabStore.getState().tabs[0]?.pinned).toBe(true);
    });
  });
});
