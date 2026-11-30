// @vitest-environment jsdom

import { agentSessionStore } from "@renderer/domains/agent/state/agentSessionStore";
import { fileSessionStore } from "@renderer/domains/files/state/fileSessionStore";
import { diffSessionStore } from "@renderer/domains/git/state/diffSessionStore";
import {
  __resetExplicitlyClosedTerminalTabIdsForTests,
  consumeExplicitlyClosedTerminalTabId,
} from "@renderer/domains/terminal/runtime/terminalCloseTombstones";
import { terminalSessionStore } from "@renderer/domains/terminal/state/terminalSessionStore";
import { afterEach, describe, expect, it, vi } from "vitest";
import { splitPaneStore } from "../../domains/workbench/state/splitPaneStore";
import { tabStore } from "../../domains/workbench/state/tabStore";
import {
  closeAllTabsWithCleanup,
  closeOtherTabsWithCleanup,
  closeTabWithCleanup,
  promoteTabWithCleanup,
} from "./tabCloseHandler";

const rpcMocks = vi.hoisted(() => ({
  closeSession: vi.fn(async () => undefined),
  enqueueWorkspaceErrorNotice: vi.fn(),
  stopPiSession: vi.fn(async () => {}),
  clearAgentStatusForSession: vi.fn(),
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

vi.mock("../../domains/agent/runtime/agentSessionRuntime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../domains/agent/runtime/agentSessionRuntime")>()),
  stopPiSession: rpcMocks.stopPiSession,
}));

vi.mock("../../domains/agent/commands/agentSessionLifecycle", () => ({
  clearAgentStatusForSession: rpcMocks.clearAgentStatusForSession,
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
const initialAgentSessionState = agentSessionStore.getState();
const initialFileSessionState = fileSessionStore.getState();
const initialDiffSessionState = diffSessionStore.getState();

/** An agent chat session with its tab, as the tab-session sync keeps them. */
function seedAgentChat(
  id: string,
  options: { pinned?: boolean; view?: "full" | "subagent"; workspaceId?: string } = {},
) {
  const workspaceId = options.workspaceId ?? "workspace-1";
  const view = options.view ?? "full";
  agentSessionStore.getState().add({ id, workspaceId, cwd: "/tmp/project", title: "Agent Chat", view, status: "live" });
  return {
    id,
    workspaceId,
    title: "Agent Chat",
    pinned: options.pinned ?? false,
    kind: view === "full" ? ("agent-chat" as const) : ("agent-subagent" as const),
    data: {},
  };
}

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
  agentSessionStore.setState(initialAgentSessionState, true);
  fileSessionStore.setState(initialFileSessionState, true);
  diffSessionStore.setState(initialDiffSessionState, true);
  vi.clearAllMocks();
  __resetExplicitlyClosedTerminalTabIdsForTests();
});

describe("tabCloseHandler", () => {
  it("stops the pi session and ends the chat when an agent chat tab closes", async () => {
    tabStore.setState({ tabs: [seedAgentChat("chat-1")] });

    closeTabWithCleanup("chat-1");
    await Promise.resolve();

    expect(rpcMocks.stopPiSession).toHaveBeenCalledWith("chat-1");
    expect(rpcMocks.clearAgentStatusForSession).toHaveBeenCalledWith("chat-1");
    expect(agentSessionStore.getState().sessions["chat-1"]).toBeUndefined();
    // The tab closes through the tab-session sync, not through the close command.
    expect(rpcMocks.closeTab).not.toHaveBeenCalled();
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

  it("ends the chats of removed sibling tabs and keeps pinned and other-workspace chats", async () => {
    tabStore.setState({
      tabs: [
        seedAgentChat("chat-keep"),
        seedAgentChat("chat-close"),
        seedAgentChat("chat-pinned", { pinned: true }),
        seedAgentChat("chat-other", { workspaceId: "workspace-2" }),
      ],
    });

    closeOtherTabsWithCleanup("chat-keep");
    await Promise.resolve();

    expect(rpcMocks.stopPiSession).toHaveBeenCalledWith("chat-close");
    expect(rpcMocks.stopPiSession).not.toHaveBeenCalledWith("chat-pinned");
    expect(rpcMocks.stopPiSession).not.toHaveBeenCalledWith("chat-other");
    expect(Object.keys(agentSessionStore.getState().sessions).sort()).toEqual([
      "chat-keep",
      "chat-other",
      "chat-pinned",
    ]);
    expect(rpcMocks.closeOtherTabs).toHaveBeenCalledWith("chat-keep");
  });

  it("closes sub-agent views with their sibling chats and leaves their process ownership to the runtime", async () => {
    tabStore.setState({
      tabs: [seedAgentChat("chat-keep"), seedAgentChat("chat-agent"), seedAgentChat("child-1", { view: "subagent" })],
    });

    closeOtherTabsWithCleanup("chat-keep");
    await vi.waitFor(() => {
      expect(rpcMocks.stopPiSession).toHaveBeenCalledWith("chat-agent");
      expect(rpcMocks.stopPiSession).toHaveBeenCalledWith("child-1");
    });
    expect(Object.keys(agentSessionStore.getState().sessions)).toEqual(["chat-keep"]);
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

  it("closes all tabs and ends agent chats for same workspace", async () => {
    tabStore.setState({
      tabs: [seedAgentChat("chat-1"), seedAgentChat("chat-2"), seedAgentChat("chat-pinned", { pinned: true })],
    });

    closeAllTabsWithCleanup("chat-1");
    await Promise.resolve();

    expect(rpcMocks.stopPiSession).toHaveBeenCalledWith("chat-1");
    expect(rpcMocks.stopPiSession).toHaveBeenCalledWith("chat-2");
    expect(rpcMocks.stopPiSession).not.toHaveBeenCalledWith("chat-pinned");
    expect(rpcMocks.closeAllTabs).toHaveBeenCalledWith("chat-1");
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

  it("removes a file session, with its content, when its tab closes", () => {
    const key = fileSessionStore
      .getState()
      .open({ workspaceId: "workspace-1", path: "a.ts", view: "file", preview: false, content: "a" });
    tabStore.setState({
      tabs: [{ id: key, workspaceId: "workspace-1", title: "a.ts", pinned: false, kind: "file", data: {} }],
    });

    closeTabWithCleanup(key);

    expect(fileSessionStore.getState().sessions[key]).toBeUndefined();
    expect(rpcMocks.closeTab).not.toHaveBeenCalled();
  });

  it("promotes a preview tab through its Domain", () => {
    const fileKey = fileSessionStore
      .getState()
      .open({ workspaceId: "workspace-1", path: "a.ts", view: "file", preview: true, content: "a" });
    const diffKey = diffSessionStore.getState().open({
      workspaceId: "workspace-1",
      path: "b.ts",
      source: { kind: "workspace" },
      oldContent: "",
      newContent: "",
      preview: true,
    });
    tabStore.setState({
      tabs: [
        { id: fileKey, workspaceId: "workspace-1", title: "a.ts", pinned: false, kind: "file", data: {} },
        { id: diffKey, workspaceId: "workspace-1", title: "diff: b.ts", pinned: false, kind: "diff", data: {} },
      ],
    });

    promoteTabWithCleanup(fileKey);
    promoteTabWithCleanup(diffKey);

    expect(fileSessionStore.getState().sessions[fileKey]?.preview).toBe(false);
    expect(diffSessionStore.getState().sessions[diffKey]?.preview).toBe(false);
  });
});
