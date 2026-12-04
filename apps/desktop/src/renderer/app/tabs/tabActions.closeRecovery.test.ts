import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { tabStore } from "@renderer/app/tabs/state/tabStore";
import { restoreAgentChatSessionsFromDaemon } from "@renderer/domains/agent";
import { agentSessionStore } from "@renderer/domains/agent/state/agentSessionStore";
import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closeTab } from "./tabActions";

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

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "pi.listActiveSessions": async () => Array.from(daemon.activeSessions.values()),
    "agentSession.listActive": async () => ({ sessions: [] }),
  })),
);

const initialTabStoreState = tabStore.getState();
const initialAgentSessionState = agentSessionStore.getState();

afterEach(() => {
  daemon.activeSessions.clear();
  vi.clearAllMocks();
  tabStore.setState(initialTabStoreState, true);
  agentSessionStore.setState(initialAgentSessionState, true);
  seedWorkspaces([]);
});

describe("tab close recovery", () => {
  it("does not restore an agent chat after close stops its daemon session", async () => {
    seedWorkspaces([{ id: "workspace-1", name: "w", projectId: "r", sourceBranch: "main", branch: "main" }]);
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
      agent: "pi",
      status: "live",
    });
    tabStore.setState({
      tabs: [{ id: "chat-1", workspaceId: "workspace-1", title: "Agent Chat", pinned: false, kind: "agent-chat" }],
    });

    closeTab("chat-1");
    await vi.waitFor(() => {
      expect(daemon.stopPiSession).toHaveBeenCalledWith("chat-1");
    });

    await restoreAgentChatSessionsFromDaemon();

    expect(agentSessionStore.getState().sessions).toEqual({});
  });
});
