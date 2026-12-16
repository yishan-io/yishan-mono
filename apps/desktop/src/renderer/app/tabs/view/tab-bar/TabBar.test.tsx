// @vitest-environment jsdom

import { copyToClipboard } from "@renderer/platform/clipboard";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dragStore } from "../../state/dragStore";
import { selectLayout } from "../../state/paneSelectors";
import { createLeaf } from "../../state/split-pane";
import { splitPaneStore } from "../../state/splitPaneStore";
import type { Tab } from "../../state/tab-list";
import { tabStore } from "../../state/tabStore";
import { SplitDropZone } from "../SplitDropZone";
import { TabBar } from "./TabBar";

const mocks = vi.hoisted(() => ({
  closeTab: vi.fn(),
  closeOtherTabs: vi.fn(),
  closeAllTabs: vi.fn(),
  promoteTab: vi.fn(),
  openAgentChat: vi.fn(),
  openRecentAgentChat: vi.fn(),
  renameAgentSession: vi.fn(),
  fetchAgentSessionFilePath: vi.fn(async () => ""),
  openBrowser: vi.fn(),
  createNewWhiteboard: vi.fn(),
  openTerminal: vi.fn(),
}));

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@renderer/platform/platform", () => ({ getRendererPlatform: () => "darwin" }));
vi.mock("@renderer/platform/clipboard", () => ({ copyToClipboard: vi.fn() }));
vi.mock("../../../../shortcuts/shortcutDisplay", () => ({ getShortcutDisplayLabelById: (id: string) => `<${id}>` }));
vi.mock("../../tabActions", () => mocks);
vi.mock("../../tabKinds", () => ({
  findTabKind: (kind: string) =>
    kind === "agent-chat" ? { kind, renderIcon: () => <span data-testid="chat-icon" /> } : undefined,
}));
vi.mock("@renderer/domains/agent", () => ({
  SessionHistoryMenu: ({
    anchorEl,
    onSelectSession,
  }: {
    anchorEl: unknown;
    onSelectSession: (s: object, t: string) => void;
  }) =>
    anchorEl ? (
      <button
        type="button"
        onClick={() => onSelectSession({ agentKind: "claude", sessionId: "s1", cwd: " " }, "Old chat")}
      >
        reopen
      </button>
    ) : null,
  agentSessionStore: { getState: () => ({ open: mocks.openAgentChat }) },
  openRecentAgentChat: mocks.openRecentAgentChat,
  fetchAgentSessionFilePath: mocks.fetchAgentSessionFilePath,
  renameAgentSession: mocks.renameAgentSession,
}));
vi.mock("@renderer/domains/browser", () => ({ openBrowser: mocks.openBrowser }));
vi.mock("@renderer/domains/files", () => ({ createNewWhiteboard: mocks.createNewWhiteboard }));
vi.mock("@renderer/domains/terminal", () => ({
  terminalSessionStore: { getState: () => ({ open: mocks.openTerminal }) },
}));
vi.mock("@renderer/domains/workspace", () => ({
  AddCommandDialog: () => null,
  useProjectCommands: () => null,
  useWorkspace: () => ({ localPath: "/repo" }),
}));

type MockDataTransfer = {
  effectAllowed: string;
  dropEffect: string;
  setData: (format: string, value: string) => void;
  getData: (format: string) => string;
};

function createDataTransfer(): MockDataTransfer {
  const values: Record<string, string> = {};

  return {
    effectAllowed: "",
    dropEffect: "",
    setData: (format, value) => {
      values[format] = value;
    },
    getData: (format) => values[format] ?? "",
  };
}

function mockRect(element: HTMLElement, left: number, width: number) {
  Object.defineProperty(element, "getBoundingClientRect", {
    configurable: true,
    value: () => ({
      left,
      width,
      right: left + width,
      top: 0,
      bottom: 0,
      height: 0,
      x: left,
      y: 0,
      toJSON: () => ({}),
    }),
  });
}

function getDraggableByTabTitle(title: string): HTMLElement {
  const button = screen.getByRole("button", { name: title });

  const wrapper = button.closest('[draggable="true"]');
  if (!wrapper) {
    throw new Error(`Missing draggable wrapper for ${title}`);
  }

  return wrapper as HTMLElement;
}

function getTabButtonByTitle(title: string): HTMLElement {
  const button = screen.getByRole("button", { name: title });
  if (!button) {
    throw new Error(`Missing tab button ${title}`);
  }

  return button;
}

const PANE_ID = "pane-1";
const initialTabs = tabStore.getState();
const initialPanes = splitPaneStore.getState();

function tab(id: string, overrides: Partial<Tab> = {}): Tab {
  return { id, workspaceId: "w1", title: `Tab ${id.toUpperCase()}`, kind: "browser", pinned: false, ...overrides };
}

function getPane() {
  const root = splitPaneStore.getState().layoutByWorkspaceId.w1?.root;
  if (root?.kind !== "leaf") throw new Error("Expected a single pane");
  return root;
}

function Harness({ focused }: { focused: boolean }) {
  const root = splitPaneStore((state) => selectLayout(state, "w1")?.root);
  const pane = root?.kind === "leaf" ? root : undefined;
  return pane ? <TabBar workspaceId="w1" pane={pane} focused={focused} /> : null;
}

function renderTabBar(tabs: Tab[] = [tab("a"), tab("b"), tab("c")], selectedTabId = tabs[0]?.id ?? "", focused = true) {
  const root = createLeaf(
    PANE_ID,
    tabs.map((item) => item.id),
    selectedTabId,
  );
  tabStore.setState({ tabs, selectedTabId });
  splitPaneStore.setState({ layoutByWorkspaceId: { w1: { root, activePaneId: PANE_ID } } });
  render(<Harness focused={focused} />);
}

function openTabMenu(title: string) {
  fireEvent.contextMenu(getDraggableByTabTitle(title), { clientX: 20, clientY: 20 });
}

function clickMenuItem(name: string | RegExp) {
  fireEvent.click(screen.getByRole("menuitem", { name }));
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  tabStore.setState(initialTabs, true);
  splitPaneStore.setState(initialPanes, true);
  dragStore.setState({ draggedTabId: "" });
});

describe("TabBar focus", () => {
  it("offers new tabs, history and split only in the focused pane", () => {
    renderTabBar(undefined, undefined, false);

    expect(screen.queryByLabelText("tabs.new")).toBeNull();
    expect(screen.queryByLabelText("tabs.history")).toBeNull();
  });
});

describe("TabBar dragging", () => {
  it("reorders after the target when dropped on its right half", () => {
    renderTabBar();
    const target = getDraggableByTabTitle("Tab B");
    const dataTransfer = createDataTransfer();
    mockRect(target, 0, 100);

    fireEvent.dragStart(getDraggableByTabTitle("Tab A"), { dataTransfer });
    fireEvent.dragOver(target, { clientX: 90, dataTransfer });
    fireEvent.drop(target, { dataTransfer });

    expect(getPane().tabIds).toEqual(["b", "a", "c"]);
    expect(dragStore.getState().draggedTabId).toBe("");
  });

  it("moves a tab to the end when dropped at the far right", () => {
    renderTabBar();
    const source = getDraggableByTabTitle("Tab A");
    const strip = source.parentElement as HTMLElement;
    const dataTransfer = createDataTransfer();
    mockRect(strip, 0, 300);

    fireEvent.dragStart(source, { dataTransfer });
    fireEvent.dragOver(strip, { clientX: 290, dataTransfer });
    fireEvent.drop(strip, { clientX: 290, dataTransfer });

    expect(getPane().tabIds).toEqual(["b", "c", "a"]);
  });

  it("leaves the tabs of another pane alone", () => {
    renderTabBar();
    dragStore.setState({ draggedTabId: "elsewhere" });
    const target = getDraggableByTabTitle("Tab B");

    expect(fireEvent.dragOver(target, { dataTransfer: createDataTransfer() })).toBe(true);
  });

  it("splits the pane when a tab is dropped on an edge of its content", () => {
    renderTabBar();
    render(
      <SplitDropZone workspaceId="w1" paneId={PANE_ID}>
        content
      </SplitDropZone>,
    );
    const zone = screen.getByTestId(`split-drop-zone-${PANE_ID}`);
    mockRect(zone, 0, 100);
    const dataTransfer = createDataTransfer();

    fireEvent.drop(zone, { clientX: 95, dataTransfer });
    expect(getPane().id).toBe(PANE_ID);
    fireEvent.dragStart(getDraggableByTabTitle("Tab A"), { dataTransfer });
    const drop = new MouseEvent("drop", { bubbles: true, cancelable: true, clientX: 95 });
    Object.assign(drop, { dataTransfer });
    fireEvent(zone, drop);

    const root = splitPaneStore.getState().layoutByWorkspaceId.w1?.root;
    expect(root).toMatchObject({ kind: "branch", direction: "horizontal", second: { tabIds: ["a"] } });
    expect(tabStore.getState().selectedTabId).toBe("a");
    expect(dragStore.getState().draggedTabId).toBe("");
  });
});

describe("TabBar tabs", () => {
  it("keeps pinned tabs outside the scrolling strip", () => {
    renderTabBar([tab("a"), tab("p", { pinned: true })]);

    expect(getDraggableByTabTitle("Tab P").parentElement).not.toBe(getDraggableByTabTitle("Tab A").parentElement);
  });

  it("selects a tab in its pane", () => {
    renderTabBar();

    fireEvent.click(getTabButtonByTitle("Tab B"));

    expect(getPane().selectedTabId).toBe("b");
    expect(tabStore.getState().selectedTabId).toBe("b");
  });

  it("closes a tab from its close button", () => {
    renderTabBar();

    fireEvent.click(within(getDraggableByTabTitle("Tab B")).getByLabelText("tabs.actions.close"));

    expect(mocks.closeTab).toHaveBeenCalledWith("b");
    expect(getPane().tabIds).toEqual(["a", "c"]);
  });

  it("unpins a tab from its pin button", () => {
    renderTabBar([tab("a", { pinned: true })]);

    fireEvent.click(screen.getByLabelText("tabs.actions.unpin"));

    expect(tabStore.getState().tabs[0]?.pinned).toBe(false);
  });

  it("keeps a preview open on double click and shows it in italics", () => {
    renderTabBar([tab("a", { isPreview: true }), tab("b")]);

    expect(screen.getByText("Tab A").style.fontStyle).toBe("italic");
    fireEvent.doubleClick(getTabButtonByTitle("Tab B"));
    expect(mocks.promoteTab).not.toHaveBeenCalled();
    fireEvent.doubleClick(getTabButtonByTitle("Tab A"));
    expect(mocks.promoteTab).toHaveBeenCalledWith("a");
  });

  it("renames a chat on double click, and no other tab", () => {
    renderTabBar([tab("a"), tab("chat", { kind: "agent-chat", title: "Chat" })]);

    fireEvent.doubleClick(getTabButtonByTitle("Tab A"));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.doubleClick(getTabButtonByTitle("Chat"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: " New name " } });
    fireEvent.click(screen.getByRole("button", { name: "tabs.renameDialog.save" }));

    expect(mocks.renameAgentSession).toHaveBeenCalledWith("chat", "New name", { byUser: true });
    expect(getPane().selectedTabId).toBe("chat");
  });

  it("marks modified tabs and shows the icon of the tab kind", () => {
    renderTabBar([tab("a", { modified: true }), tab("b", { kind: "agent-chat" })]);

    expect(screen.getByTestId("tab-dirty-dot-a")).toBeTruthy();
    expect(screen.queryByTestId("tab-dirty-dot-b")).toBeNull();
    expect(within(getDraggableByTabTitle("Tab B")).getByTestId("chat-icon")).toBeTruthy();
  });
});

describe("TabBar buttons", () => {
  it.each([
    ["terminal.title", mocks.openTerminal, { workspaceId: "w1", title: "terminal.title" }],
    ["tabs.createMenu.browser", mocks.openBrowser, { workspaceId: "w1" }],
    ["tabs.createMenu.whiteboard", mocks.createNewWhiteboard, "w1"],
    ["agentChat.title", mocks.openAgentChat, { workspaceId: "w1", title: "agentChat.title", cwd: "/repo" }],
  ])("creates a tab: %s", (label, command, input) => {
    renderTabBar();

    fireEvent.click(screen.getByLabelText("tabs.new"));
    expect(screen.getByText("<open-terminal>")).toBeTruthy();
    clickMenuItem(`tabs.createMenu.label: ${label}`);

    expect(command).toHaveBeenCalledExactlyOnceWith(input);
  });

  it("reopens a past chat in the workspace", () => {
    renderTabBar();

    fireEvent.click(screen.getByLabelText("tabs.history"));
    fireEvent.click(screen.getByText("reopen"));

    expect(mocks.openRecentAgentChat).toHaveBeenCalledWith({
      chat: { agentKind: "claude", sessionId: "s1", cwd: " " },
      workspaceId: "w1",
      cwd: "/repo",
      title: "Old chat",
    });
  });

  it("splits the selected tab off", () => {
    renderTabBar();

    fireEvent.click(screen.getByLabelText("tabs.split.label"));
    clickMenuItem("tabs.split.down");

    const root = splitPaneStore.getState().layoutByWorkspaceId.w1?.root;
    expect(root).toMatchObject({ kind: "branch", direction: "vertical", second: { tabIds: ["a"] } });
  });

  it("keeps the last tab of a pane where it is", () => {
    renderTabBar([tab("a")]);

    fireEvent.click(screen.getByLabelText("tabs.split.label"));
    clickMenuItem("tabs.split.right");

    expect(getPane().tabIds).toEqual(["a"]);
  });
});

describe("TabBar context menu", () => {
  beforeEach(() => {
    mocks.fetchAgentSessionFilePath.mockResolvedValue("");
  });

  it.each([
    ["tabs.actions.close", mocks.closeTab],
    ["tabs.actions.closeOthers", mocks.closeOtherTabs],
    ["tabs.actions.closeAll", mocks.closeAllTabs],
  ])("%s", (label, command) => {
    renderTabBar();

    openTabMenu("Tab B");
    expect(getPane().selectedTabId).toBe("b");
    clickMenuItem(label);

    expect(command).toHaveBeenCalledExactlyOnceWith("b");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("keeps a preview open, also when it is pinned", () => {
    renderTabBar([tab("a", { isPreview: true })]);

    openTabMenu("Tab A");
    clickMenuItem("tabs.actions.keepOpen");
    openTabMenu("Tab A");
    clickMenuItem("tabs.actions.pin");

    expect(mocks.promoteTab.mock.calls).toEqual([["a"], ["a"]]);
    expect(tabStore.getState().tabs[0]?.pinned).toBe(true);
  });

  it("pins a permanent tab without promoting it", () => {
    renderTabBar();

    openTabMenu("Tab A");
    clickMenuItem("tabs.actions.pin");

    expect(mocks.promoteTab).not.toHaveBeenCalled();
    expect(tabStore.getState().tabs[0]?.pinned).toBe(true);
  });

  it("offers session details only for agent tabs", () => {
    renderTabBar();

    openTabMenu("Tab B");

    expect(screen.queryByRole("menuitem", { name: "tabs.actions.copySessionId" })).toBeNull();
    expect(mocks.fetchAgentSessionFilePath).not.toHaveBeenCalled();
  });

  it("copies the session id and the transcript path of a chat", async () => {
    mocks.fetchAgentSessionFilePath.mockResolvedValue("/sessions/chat.jsonl");
    renderTabBar([tab("chat", { kind: "agent-chat", title: "Chat" })]);

    openTabMenu("Chat");
    clickMenuItem("tabs.actions.copySessionId");
    expect(copyToClipboard).toHaveBeenCalledWith("chat");

    openTabMenu("Chat");
    const item = screen.getByRole("menuitem", { name: "tabs.actions.copySessionFilePath" });
    await waitFor(() => expect(item.getAttribute("aria-disabled")).not.toBe("true"));
    fireEvent.click(item);
    expect(copyToClipboard).toHaveBeenLastCalledWith("/sessions/chat.jsonl");
  });

  it("cannot copy the path of a transcript that does not exist yet", async () => {
    renderTabBar([tab("chat", { kind: "agent-chat", title: "Chat" })]);

    openTabMenu("Chat");
    await waitFor(() => expect(mocks.fetchAgentSessionFilePath).toHaveBeenCalledWith("chat"));

    const item = screen.getByRole("menuitem", { name: "tabs.actions.copySessionFilePath" });
    expect(item.getAttribute("aria-disabled")).toBe("true");
  });
});
