// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../../../state/agentChatStore";
import { type AgentSession, agentSessionStore } from "../../../state/agentSessionStore";
import { useSessionLifecycle } from "./useSessionLifecycle";

type ConnectionStatus = "connected" | "disconnected";

const mocks = vi.hoisted(() => ({
  statusListener: null as ((status: ConnectionStatus) => void) | null,
  startAgentChatSession: vi.fn(async () => {}),
  recoverAgentSessionAfterReconnect: vi.fn(async () => {}),
}));

vi.mock("../../../runtime/startAgentSession", () => ({
  startAgentChatSession: mocks.startAgentChatSession,
}));

vi.mock("../../../runtime/agentSessionRuntime", () => ({
  recoverAgentSessionAfterReconnect: mocks.recoverAgentSessionAfterReconnect,
}));

vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: {
    subscribeConnectionStatus: (listener: (status: ConnectionStatus) => void) => {
      mocks.statusListener = listener;
      return () => {
        if (mocks.statusListener === listener) {
          mocks.statusListener = null;
        }
      };
    },
  },
}));

const initialAgentChatStoreState = agentChatStore.getState();
const initialAgentSessionState = agentSessionStore.getState();

afterEach(() => {
  cleanup();
  agentChatStore.setState(initialAgentChatStoreState, true);
  agentSessionStore.setState(initialAgentSessionState, true);
  mocks.statusListener = null;
  vi.clearAllMocks();
});

function seedChat(id: string, overrides: Partial<AgentSession> = {}) {
  agentSessionStore.getState().add({
    id,
    workspaceId: "workspace-1",
    cwd: "/tmp/project",
    title: "Agent Chat",
    view: "full",
    agent: "pi",
    status: "live",
    ...overrides,
  });
}

async function reconnect() {
  const listener = mocks.statusListener;
  act(() => listener?.("connected")); // initial observed state
  act(() => listener?.("disconnected"));
  await act(async () => listener?.("connected")); // reconnect → recovery
}

describe("useSessionLifecycle React binding", () => {
  it("starts the session of the chat on mount", async () => {
    seedChat("session-1");
    renderHook(() => useSessionLifecycle("session-1"));
    await act(async () => {});

    expect(mocks.startAgentChatSession).toHaveBeenCalledTimes(1);
    expect(mocks.startAgentChatSession).toHaveBeenCalledWith("session-1");
  });

  it("recovers the live session after a daemon reconnect", async () => {
    seedChat("session-1");
    agentChatStore.getState().initSession("session-1", "session-1");

    renderHook(() => useSessionLifecycle("session-1"));
    await act(async () => {});
    await reconnect();

    expect(mocks.recoverAgentSessionAfterReconnect).toHaveBeenCalledTimes(1);
    expect(mocks.recoverAgentSessionAfterReconnect).toHaveBeenCalledWith({
      sessionId: "session-1",
      workspaceId: "workspace-1",
      cwd: "/tmp/project",
      view: "full",
    });
  });

  it("skips recovery for read-only subagent views", async () => {
    seedChat("child-session-1", { view: "subagent", parentSessionId: "parent-session-1" });
    agentChatStore.getState().initSession("child-session-1", "child-session-1");

    renderHook(() => useSessionLifecycle("child-session-1"));
    await act(async () => {});
    await reconnect();

    expect(mocks.recoverAgentSessionAfterReconnect).not.toHaveBeenCalled();
    // Only the mount-time start ran; the reconnect must not re-create the
    // child session standalone.
    expect(mocks.startAgentChatSession).toHaveBeenCalledTimes(1);
  });

  it("skips recovery for an ended chat, which the user continues", async () => {
    seedChat("session-ended", { status: "ended" });
    agentChatStore.getState().initSession("session-ended", "session-ended");

    renderHook(() => useSessionLifecycle("session-ended"));
    await act(async () => {});
    await reconnect();

    expect(mocks.recoverAgentSessionAfterReconnect).not.toHaveBeenCalled();
  });
});
