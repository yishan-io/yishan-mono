// @vitest-environment jsdom

import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appHotkeys } from "../../../shortcuts/appHotkeys";
import { splitPaneStore } from "../state/splitPaneStore";
import { tabStore } from "../state/tabStore";
import { useTabShortcuts } from "./useTabShortcuts";

const mocks = vi.hoisted(() => ({
  closeTab: vi.fn(),
  reloadWebview: vi.fn(),
  openAgentChat: vi.fn(),
  openClaudeCode: vi.fn(),
  selectTab: vi.fn(),
  selectPaneTab: vi.fn(),
}));

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("../tabActions", () => ({
  closeTab: mocks.closeTab,
  promoteTab: vi.fn(),
}));
vi.mock("../tabKinds", () => ({ findTabKind: () => undefined }));
vi.mock("@renderer/domains/browser", () => ({ openBrowser: vi.fn(), reloadWebview: mocks.reloadWebview }));
vi.mock("@renderer/domains/files", () => ({ createNewWhiteboard: vi.fn() }));
vi.mock("@renderer/domains/terminal", () => ({ terminalSessionStore: { getState: () => ({ open: vi.fn() }) } }));
vi.mock("@renderer/domains/agent", () => ({
  agentSessionStore: { getState: () => ({ open: mocks.openAgentChat }) },
  openClaudeCode: mocks.openClaudeCode,
}));
vi.mock("@renderer/domains/workspace", () => ({
  getWorkspaces: () => [{ id: "w1", localPath: "/repo" }],
  workspaceStore: { getState: () => ({ activeWorkspaceId: "w1" }) },
}));

const TABS = [
  { id: "terminal-1", kind: "terminal", pinned: false },
  { id: "browser-1", kind: "browser", pinned: false },
  { id: "chat-1", kind: "agent-chat", pinned: true },
];

function Probe() {
  useTabShortcuts();
  return null;
}

function renderShortcuts(platform: "mac" | "linux" = "mac") {
  return render(
    <HotkeysProvider appHotkeys={appHotkeys} defaultOptions={{ platform, hotkey: { capture: true } }}>
      <Probe />
    </HotkeysProvider>,
  );
}

function selectTab(tabId: string) {
  tabStore.setState({ selectedTabId: tabId });
}

/** Presses Cmd+key, or Ctrl+key with `ctrl`, on `target`; returns whether a shortcut took it. */
function press(key: string, { ctrl = false, shift = false, target = document.body as Element } = {}): boolean {
  const code = /^\d$/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`;
  return !fireEvent.keyDown(target, { key, code, metaKey: !ctrl, ctrlKey: ctrl, shiftKey: shift });
}

describe("useTabShortcuts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tabStore.setState({
      tabs: TABS as never,
      selectedTabId: "terminal-1",
      selectTab: mocks.selectTab,
    });
    splitPaneStore.setState({
      getActivePane: () => ({ id: "pane-1", tabIds: TABS.map((tab) => tab.id) }) as never,
      selectTab: mocks.selectPaneTab,
    });
  });

  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
    window.desktop = undefined;
  });

  it("closes the selected tab", () => {
    renderShortcuts();

    expect(press("w")).toBe(true);

    expect(mocks.closeTab).toHaveBeenCalledWith("terminal-1");
  });

  it("leaves Ctrl+W to a focused terminal outside macOS", () => {
    window.desktop = { platform: "linux" } as never;
    renderShortcuts("linux");
    const terminal = document.createElement("div");
    terminal.className = "xterm";
    const input = document.createElement("textarea");
    terminal.append(input);
    document.body.append(terminal);
    input.focus();

    expect(press("w", { ctrl: true, target: input })).toBe(false);
    expect(press("w", { ctrl: true })).toBe(false);
    document.body.focus();
    input.blur();
    expect(press("w", { ctrl: true })).toBe(true);

    expect(mocks.closeTab).toHaveBeenCalledOnce();
  });

  it("selects tabs by position in the active pane, pinned tabs first", () => {
    renderShortcuts();

    press("1");
    press("3");

    expect(mocks.selectTab.mock.calls).toEqual([["chat-1"], ["browser-1"]]);
    expect(mocks.selectPaneTab).toHaveBeenCalledWith("w1", "pane-1", "chat-1");
  });

  it("reloads only a selected browser tab and leaves Mod+R alone elsewhere", () => {
    renderShortcuts();

    expect(press("r")).toBe(false);
    selectTab("browser-1");
    expect(press("r")).toBe(true);

    expect(mocks.reloadWebview).toHaveBeenCalledExactlyOnceWith("browser-1");
  });

  it("opens an agent chat in the active workspace", () => {
    renderShortcuts();

    press("a", { shift: true });

    expect(mocks.openAgentChat).toHaveBeenCalledWith({ workspaceId: "w1", cwd: "/repo" });
  });

  it("opens Claude Code in the active workspace", () => {
    renderShortcuts();

    press("c", { shift: true });

    expect(mocks.openClaudeCode).toHaveBeenCalledWith({
      workspaceId: "w1",
      cwd: "/repo",
      title: "agentChat.claude.title",
    });
  });
});
