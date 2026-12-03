import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../state/agentChatStore";
import { type AgentSession, agentSessionStore } from "../state/agentSessionStore";
import { startAgentChatSession } from "./startAgentSession";

const initialAgentChatStoreState = agentChatStore.getState();
const initialAgentSessionState = agentSessionStore.getState();

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  attach: vi.fn(),
  stop: vi.fn(),
  send: vi.fn(),
  listSessions: vi.fn(),
  listActiveSessions: vi.fn(),
  getSessionFile: vi.fn(),
  listModels: vi.fn(),
  listProviders: vi.fn(),
  removeProvider: vi.fn(),
  rename: vi.fn(),
  runChatPrompt: vi.fn(),
  saveProvider: vi.fn(),
  closeAgentSession: vi.fn(),
  ensureChatSession: vi.fn(),
  getDetectionStatuses: vi.fn(),
  listDetectionStatuses: vi.fn(),
}));

vi.mock("@shared/ids/generateId", () => ({
  generateId: vi.fn(() => "generated-session-id"),
}));

vi.mock("../subscriptions/agentChatEventRouter", () => ({
  ensureAgentChatEventRouterReady: vi.fn(() => Promise.resolve()),
  registerAgentChatEventRouter: vi.fn(() => () => {}),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "pi.attach": mocks.attach,
    "pi.getSessionFile": mocks.getSessionFile,
    "pi.listActiveSessions": mocks.listActiveSessions,
    "agent.listModels": mocks.listModels,
    "pi.listProviders": mocks.listProviders,
    "pi.listSessions": mocks.listSessions,
    "pi.removeProvider": mocks.removeProvider,
    "pi.rename": mocks.rename,
    "pi.saveProvider": mocks.saveProvider,
    "pi.send": mocks.send,
    "pi.start": mocks.start,
    "pi.stop": mocks.stop,
  })),
);

afterEach(() => {
  agentChatStore.setState(initialAgentChatStoreState, true);
  agentSessionStore.setState(initialAgentSessionState, true);
  // The reopen test leaves a deferred pi.stop implementation behind; reset it so
  // later tests never hang on an unresolved stop.
  mocks.stop.mockReset();
  vi.clearAllMocks();
});

/** A chat shown by the agent session store that was opened before (it resumes its Pi session). */
function seedChat(id: string, overrides: Partial<AgentSession> = {}) {
  agentSessionStore.getState().add({
    id,
    workspaceId: "workspace-1",
    cwd: "/tmp/project",
    title: "Agent Chat",
    view: "full",
    status: "live",
    ...overrides,
  });
}

describe("startAgentChatSession", () => {
  it("classifies pre-existing history as interrupted after a fresh start", async () => {
    mocks.attach.mockRejectedValue({ code: -32004, message: "agent session not found" });
    mocks.start.mockResolvedValue({ sessionId: "session-1" });

    seedChat("session-1");
    await startAgentChatSession("session-1");

    expect(agentChatStore.getState().sessionsByTabId["session-1"]?.subagentSessionEndedAtMs).not.toBeNull();
  });

  it("does not rehydrate an already loaded session when its UI remounts", async () => {
    mocks.start.mockResolvedValue({ sessionId: "session-loaded" });
    seedChat("session-loaded");

    await startAgentChatSession("session-loaded");
    agentChatStore.getState().replaceMessages("session-loaded", []);
    agentChatStore.getState().setAvailableModels("session-loaded", []);
    agentChatStore.getState().markStateLoaded("session-loaded");
    mocks.send.mockClear();

    await startAgentChatSession("session-loaded");

    expect(mocks.send).not.toHaveBeenCalledWith(
      expect.objectContaining({ command: expect.objectContaining({ type: "get_messages" }) }),
    );
    expect(mocks.send).not.toHaveBeenCalledWith(
      expect.objectContaining({ command: expect.objectContaining({ type: "get_state" }) }),
    );
    expect(mocks.send).not.toHaveBeenCalledWith(
      expect.objectContaining({ command: expect.objectContaining({ type: "get_available_models" }) }),
    );
    expect(mocks.send).not.toHaveBeenCalledWith(
      expect.objectContaining({ command: expect.objectContaining({ type: "get_session_stats" }) }),
    );
  });

  it("keeps rows live after an attach to a still-alive process", async () => {
    mocks.attach.mockResolvedValue({ ok: true });

    seedChat("session-attach");
    await startAgentChatSession("session-attach");

    expect(agentChatStore.getState().sessionsByTabId["session-attach"]?.subagentSessionEndedAtMs).toBeNull();
  });
});
