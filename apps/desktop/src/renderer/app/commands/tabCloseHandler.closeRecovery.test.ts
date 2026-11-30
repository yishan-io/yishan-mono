// @vitest-environment jsdom

import { restoreAgentChatSessionsFromDaemon } from "@renderer/domains/agent";
import { agentSessionStore } from "@renderer/domains/agent/state/agentSessionStore";
import { chatStore } from "@renderer/domains/agent/state/chatStore";
import { tabStore } from "@renderer/domains/workbench/state/tabStore";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closeTabWithCleanup } from "./tabCloseHandler";

const daemon = vi.hoisted(() => {
  const activeSessions = new Map<string, { sessionId: string; tabId: string; workspaceId: string; cwd: string }>();
  return {
    activeSessions,
    stopPiSession: vi.fn(async (tabId: string) => {
      activeSessions.delete(tabId);
    }),
  };
});

vi.mock("@renderer/domains/agent/runtime/agentSessionRuntime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/domains/agent/runtime/agentSessionRuntime")>()),
  stopPiSession: daemon.stopPiSession,
}));

const initialTabStoreState = tabStore.getState();
const initialChatStoreState = chatStore.getState();
const initialAgentSessionState = agentSessionStore.getState();

afterEach(() => {
  daemon.activeSessions.clear();
  vi.clearAllMocks();
  tabStore.setState(initialTabStoreState, true);
  chatStore.setState(initialChatStoreState, true);
  agentSessionStore.setState(initialAgentSessionState, true);
  seedWorkspaces([]);
});

describe("tab close recovery", () => {
  it("does not restore an agent chat after close stops its daemon session", async () => {
    seedWorkspaces([
      { id: "workspace-1", name: "w", title: "w", repoId: "r", sourceBranch: "main", branch: "main", summaryId: "s" },
    ]);
    daemon.activeSessions.set("chat-1", {
      sessionId: "chat-1",
      tabId: "chat-1",
      workspaceId: "workspace-1",
      cwd: "/tmp/workspace-1",
    });
    agentSessionStore.getState().add({
      id: "chat-1",
      workspaceId: "workspace-1",
      cwd: "/tmp/workspace-1",
      title: "Agent Chat",
      view: "full",
      status: "live",
    });
    tabStore.setState({
      tabs: [
        { id: "chat-1", workspaceId: "workspace-1", title: "Agent Chat", pinned: false, kind: "agent-chat", data: {} },
      ],
    });

    closeTabWithCleanup("chat-1");
    await vi.waitFor(() => {
      expect(daemon.stopPiSession).toHaveBeenCalledWith("chat-1");
    });

    await restoreAgentChatSessionsFromDaemon(async () => Array.from(daemon.activeSessions.values()));

    expect(agentSessionStore.getState().sessions).toEqual({});
  });
});
