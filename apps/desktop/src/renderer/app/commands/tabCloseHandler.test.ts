// @vitest-environment jsdom

import {
  __resetExplicitlyClosedTerminalTabIdsForTests,
  consumeExplicitlyClosedTerminalTabId,
} from "@renderer/domains/terminal/runtime/terminalCloseTombstones";
import { terminalSessionStore } from "@renderer/domains/terminal/state/terminalSessionStore";
import { afterEach, describe, expect, it, vi } from "vitest";
import { splitPaneStore } from "../../domains/workbench/state/splitPaneStore";
import { tabStore } from "../../domains/workbench/state/tabStore";
import { closeAllTabsWithCleanup, closeOtherTabsWithCleanup, closeTabWithCleanup } from "./tabCloseHandler";

const rpcMocks = vi.hoisted(() => ({
  closeAgentSession: vi.fn(),
  closeSession: vi.fn(async () => undefined),
  enqueueWorkspaceErrorNotice: vi.fn(),
  stopPiSession: vi.fn(async () => {}),
  clearAgentChatComposerFocus: vi.fn(),
  clearTerminalAgentStatus: vi.fn(),
  closeTab: vi.fn(),
  closeOtherTabs: vi.fn(),
  closeAllTabs: vi.fn(),
}));

vi.mock("@renderer/domains/workbench", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/workbench")>();
  return {
    ...actual,
    closeTab: rpcMocks.closeTab,
    closeOtherTabs: rpcMocks.closeOtherTabs,
    closeAllTabs: rpcMocks.closeAllTabs,
  };
});

vi.mock("../../domains/agent/commands/agentChatCommands", () => ({
  stopPiSession: rpcMocks.stopPiSession,
}));

vi.mock("../../domains/agent/commands/agentSessionLifecycle", () => ({
  clearTerminalAgentStatus: rpcMocks.clearTerminalAgentStatus,
}));

vi.mock("../../domains/workbench/runtime/tabFocusIntent", () => ({
  clearTabFocus: rpcMocks.clearAgentChatComposerFocus,
}));

vi.mock("@renderer/domains/workspace/state/workspaceLifecycleNoticeStore", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@renderer/domains/workspace/state/workspaceLifecycleNoticeStore")>();
  return {
    ...actual,
    enqueueWorkspaceErrorNotice: rpcMocks.enqueueWorkspaceErrorNotice,
  };
});

vi.mock("@renderer/domains/terminal/daemon/daemonTerminalClient", () => ({
  terminalRpc: () => ({ closeSession: rpcMocks.closeSession }),
}));

const initialTabStoreState = tabStore.getState();
const initialSplitPaneStoreState = splitPaneStore.getState();
const initialTerminalSessionState = terminalSessionStore.getState();

/** A terminal session with its tab, as the tab-session sync keeps them. */
function seedTerminal(id: string, options: { daemonSessionId?: string; pinned?: boolean; title?: string } = {}) {
  terminalSessionStore.getState().add({
    id,
    workspaceId: "workspace-1",
    title: options.title ?? "Terminal",
    daemonSessionId: options.daemonSessionId,
  });
  return {
    id,
    workspaceId: "workspace-1",
    title: options.title ?? "Terminal",
    pinned: options.pinned ?? false,
    kind: "terminal" as const,
    data: { title: options.title ?? "Terminal" },
  };
}

afterEach(() => {
  tabStore.setState(initialTabStoreState, true);
  splitPaneStore.setState(initialSplitPaneStoreState, true);
  terminalSessionStore.setState(initialTerminalSessionState, true);
  vi.clearAllMocks();
  __resetExplicitlyClosedTerminalTabIdsForTests();
});

describe("tabCloseHandler", () => {
  it("stops the pi session when an agent-chat tab with a session id closes", async () => {
    tabStore.setState({
      tabs: [
        {
          id: "tab-1",
          workspaceId: "workspace-1",
          title: "Agent Chat",
          pinned: false,
          kind: "agent-chat",
          data: { cwd: "/tmp/project", sessionId: "session-1" },
        },
      ],
    });

    closeTabWithCleanup("tab-1");
    await Promise.resolve();

    expect(rpcMocks.stopPiSession).toHaveBeenCalledWith("tab-1");
    expect(rpcMocks.closeTab).toHaveBeenCalledWith("tab-1", undefined);
  });

  it("ends the terminal session and closes its daemon session when a terminal tab is closed", async () => {
    const tab = seedTerminal("tab-terminal-1", { daemonSessionId: "terminal-session-1", title: "Codex" });
    tabStore.setState({ tabs: [tab] });

    closeTabWithCleanup("tab-terminal-1");
    await Promise.resolve();

    expect(rpcMocks.closeSession).toHaveBeenCalledWith({ sessionId: "terminal-session-1" });
    expect(terminalSessionStore.getState().sessions["tab-terminal-1"]).toBeUndefined();
    // The tab closes through the tab-session sync, not through the close command.
    expect(rpcMocks.closeTab).not.toHaveBeenCalled();
  });

  it("ends the session without a daemon call when no daemon session id is bound yet", async () => {
    const tab = seedTerminal("tab-terminal-pending");
    tabStore.setState({ tabs: [tab] });

    closeTabWithCleanup("tab-terminal-pending");
    await Promise.resolve();

    expect(rpcMocks.closeSession).not.toHaveBeenCalled();
    expect(terminalSessionStore.getState().sessions["tab-terminal-pending"]).toBeUndefined();
  });

  it("clears deferred composer focus when an agent-chat tab closes", () => {
    tabStore.setState({
      tabs: [
        {
          id: "tab-agent-chat",
          workspaceId: "workspace-1",
          title: "Agent Chat",
          pinned: false,
          kind: "agent-chat",
          data: { cwd: "/tmp/project" },
        },
      ],
    });

    closeTabWithCleanup("tab-agent-chat");

    expect(rpcMocks.clearAgentChatComposerFocus).toHaveBeenCalledWith("tab-agent-chat");
    expect(rpcMocks.closeTab).toHaveBeenCalledWith("tab-agent-chat", undefined);
  });

  it("releases agent-chat sessions for removed sibling tabs", async () => {
    tabStore.setState({
      tabs: [
        {
          id: "tab-1",
          workspaceId: "workspace-1",
          title: "A",
          pinned: false,
          kind: "agent-chat",
          data: { cwd: "/tmp/project", sessionId: "session-1" },
        },
        {
          id: "tab-2",
          workspaceId: "workspace-1",
          title: "B",
          pinned: false,
          kind: "agent-chat",
          data: { cwd: "/tmp/project", sessionId: "session-2" },
        },
        {
          id: "tab-pinned",
          workspaceId: "workspace-1",
          title: "Pinned",
          pinned: true,
          kind: "agent-chat",
          data: { cwd: "/tmp/project", sessionId: "session-pinned" },
        },
        {
          id: "tab-3",
          workspaceId: "workspace-2",
          title: "C",
          pinned: false,
          kind: "agent-chat",
          data: { cwd: "/tmp/other", sessionId: "session-3" },
        },
      ],
    });

    closeOtherTabsWithCleanup("tab-1");
    await Promise.resolve();

    expect(rpcMocks.stopPiSession).toHaveBeenCalledWith("tab-2");
    expect(rpcMocks.stopPiSession).not.toHaveBeenCalledWith("tab-pinned");
    expect(rpcMocks.stopPiSession).not.toHaveBeenCalledWith("tab-3");
    expect(rpcMocks.closeOtherTabs).toHaveBeenCalledWith("tab-1");
  });

  it("releases all agent-chat tabs while leaving child-session ownership to detail tabs", async () => {
    tabStore.setState({
      tabs: [
        {
          id: "tab-keep",
          workspaceId: "workspace-1",
          title: "Keep",
          pinned: false,
          kind: "agent-chat",
          data: { cwd: "/tmp/project", sessionId: "session-keep", userRenamed: false, sessionView: "full" },
        },
        {
          id: "tab-agent",
          workspaceId: "workspace-1",
          title: "Agent",
          pinned: false,
          kind: "agent-chat",
          data: { cwd: "/tmp/project", sessionId: "agent-session", userRenamed: false, sessionView: "full" },
        },
        {
          id: "tab-subagent-detail",
          workspaceId: "workspace-1",
          title: "Sub-agent",
          pinned: false,
          kind: "agent-chat",
          data: {
            cwd: "/tmp/project",
            sessionId: "child-session",
            userRenamed: false,
            sessionView: "subagent-detail",
          },
        },
      ],
    });

    closeOtherTabsWithCleanup("tab-keep");
    await vi.waitFor(() => {
      expect(rpcMocks.stopPiSession).toHaveBeenCalledWith("tab-agent");
      expect(rpcMocks.stopPiSession).toHaveBeenCalledWith("tab-subagent-detail");
    });
    expect(rpcMocks.clearAgentChatComposerFocus).toHaveBeenCalledWith("tab-agent");
    expect(rpcMocks.clearAgentChatComposerFocus).toHaveBeenCalledWith("tab-subagent-detail");
  });

  it("ends terminal sessions for removed sibling tabs", async () => {
    tabStore.setState({
      tabs: [
        seedTerminal("tab-terminal-keep", { daemonSessionId: "terminal-session-1" }),
        seedTerminal("tab-terminal-close", { daemonSessionId: "terminal-session-2" }),
        seedTerminal("tab-terminal-pinned", { daemonSessionId: "terminal-session-pinned", pinned: true }),
      ],
    });

    closeOtherTabsWithCleanup("tab-terminal-keep");
    await Promise.resolve();

    expect(rpcMocks.closeSession).toHaveBeenCalledWith({ sessionId: "terminal-session-2" });
    expect(rpcMocks.closeSession).not.toHaveBeenCalledWith({ sessionId: "terminal-session-pinned" });
    expect(rpcMocks.closeSession).not.toHaveBeenCalledWith({ sessionId: "terminal-session-1" });
    expect(Object.keys(terminalSessionStore.getState().sessions).sort()).toEqual([
      "tab-terminal-keep",
      "tab-terminal-pinned",
    ]);
    expect(rpcMocks.closeOtherTabs).toHaveBeenCalledWith("tab-terminal-keep");
  });

  it("records tombstones for terminal tabs closed via closeOtherTabs", async () => {
    tabStore.setState({
      tabs: [
        seedTerminal("tab-terminal-keep", { daemonSessionId: "terminal-session-keep" }),
        seedTerminal("tab-terminal-close", { daemonSessionId: "terminal-session-2" }),
      ],
    });

    closeOtherTabsWithCleanup("tab-terminal-keep");
    await Promise.resolve();

    expect(consumeExplicitlyClosedTerminalTabId("tab-terminal-close")).toBe(true);
    expect(consumeExplicitlyClosedTerminalTabId("tab-terminal-keep")).toBe(false);
  });

  it("shows an error notice when terminal cleanup fails", async () => {
    tabStore.setState({ tabs: [seedTerminal("tab-terminal-1", { daemonSessionId: "terminal-session-1" })] });
    rpcMocks.closeSession.mockRejectedValueOnce(new Error("permission denied"));

    closeTabWithCleanup("tab-terminal-1");
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(rpcMocks.enqueueWorkspaceErrorNotice).toHaveBeenCalledWith({
      title: "Failed to close terminal session",
      message: "Could not clean up terminal session terminal-session-1: permission denied",
    });
  });

  it("closes all tabs and releases agent-chat sessions for same workspace", async () => {
    tabStore.setState({
      tabs: [
        {
          id: "tab-1",
          workspaceId: "workspace-1",
          title: "A",
          pinned: false,
          kind: "agent-chat",
          data: { cwd: "/tmp/project", sessionId: "session-1" },
        },
        {
          id: "tab-2",
          workspaceId: "workspace-1",
          title: "B",
          pinned: false,
          kind: "agent-chat",
          data: { cwd: "/tmp/project", sessionId: "session-2" },
        },
        {
          id: "tab-pinned",
          workspaceId: "workspace-1",
          title: "Pinned",
          pinned: true,
          kind: "agent-chat",
          data: { cwd: "/tmp/project", sessionId: "session-pinned" },
        },
      ],
    });

    closeAllTabsWithCleanup("tab-1");
    await Promise.resolve();

    expect(rpcMocks.stopPiSession).toHaveBeenCalledWith("tab-1");
    expect(rpcMocks.stopPiSession).toHaveBeenCalledWith("tab-2");
    expect(rpcMocks.stopPiSession).not.toHaveBeenCalledWith("tab-pinned");
    expect(rpcMocks.closeAllTabs).toHaveBeenCalledWith("tab-1");
  });

  it("ends terminal sessions for workspace tabs during close all", async () => {
    tabStore.setState({
      tabs: [
        seedTerminal("tab-terminal-1", { daemonSessionId: "terminal-session-3" }),
        seedTerminal("tab-terminal-2", { daemonSessionId: "terminal-session-4" }),
        seedTerminal("tab-terminal-pinned", { daemonSessionId: "terminal-session-pinned", pinned: true }),
      ],
    });

    closeAllTabsWithCleanup("tab-terminal-1");
    await Promise.resolve();

    expect(rpcMocks.closeSession).toHaveBeenCalledWith({ sessionId: "terminal-session-3" });
    expect(rpcMocks.closeSession).toHaveBeenCalledWith({ sessionId: "terminal-session-4" });
    expect(rpcMocks.closeSession).not.toHaveBeenCalledWith({ sessionId: "terminal-session-pinned" });
    expect(Object.keys(terminalSessionStore.getState().sessions)).toEqual(["tab-terminal-pinned"]);
    expect(rpcMocks.closeAllTabs).toHaveBeenCalledWith("tab-terminal-1");
  });

  it("records tombstones for terminal tabs closed via closeAllTabs", async () => {
    tabStore.setState({
      tabs: [
        seedTerminal("tab-terminal-1", { daemonSessionId: "terminal-session-3" }),
        seedTerminal("tab-terminal-2", { daemonSessionId: "terminal-session-4" }),
      ],
    });

    closeAllTabsWithCleanup("tab-terminal-1");
    await Promise.resolve();

    expect(consumeExplicitlyClosedTerminalTabId("tab-terminal-1")).toBe(true);
    expect(consumeExplicitlyClosedTerminalTabId("tab-terminal-2")).toBe(true);
  });
});
