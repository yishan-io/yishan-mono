// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { agentChatTabKind, agentSubagentTabKind } from "./agentTabKinds";
import { agentSessionStore } from "./state/agentSessionStore";

const flows = vi.hoisted(() => ({ closeAgentSession: vi.fn() }));
vi.mock("./agentSessionFlows", () => flows);
vi.mock("./features/agent-chat/chat/AgentChatView", () => ({ AgentChatView: () => null }));

const initialState = agentSessionStore.getState();

afterEach(() => {
  agentSessionStore.setState(initialState, true);
  vi.clearAllMocks();
});

describe("agent tab kinds", () => {
  it("shows full chats and sub-agent views as tabs of their own kind, keyed by session id", () => {
    const chat = agentSessionStore.getState().open({ workspaceId: "w1", cwd: "/a", title: "Plan" });
    agentSessionStore.getState().add({
      id: "child-1",
      workspaceId: "w1",
      cwd: "/a",
      title: "Builder",
      view: "subagent",
      parentSessionId: chat,
      status: "live",
    });

    expect(agentChatTabKind.kind).toBe("agent-chat");
    expect(agentChatTabKind.getSessions()).toEqual([{ key: chat, workspaceId: "w1", title: "Plan", reveal: true }]);
    expect(agentSubagentTabKind.kind).toBe("agent-subagent");
    expect(agentSubagentTabKind.getSessions()).toEqual([
      { key: "child-1", workspaceId: "w1", title: "Builder", reveal: undefined },
    ]);
  });

  it("keeps chats mounted in the background and notifies on store changes", () => {
    const listener = vi.fn();
    const unsubscribe = agentChatTabKind.subscribe(listener);

    agentSessionStore.getState().open({ workspaceId: "w1", cwd: "/a" });

    expect(agentChatTabKind.keepMounted).toBe(true);
    expect(agentSubagentTabKind.keepMounted).toBe(true);
    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });

  it("ends the chat when its tab is closed and drops the reveal request once revealed", () => {
    const id = agentSessionStore.getState().open({ workspaceId: "w1", cwd: "/a" });

    agentChatTabKind.onRevealed?.(id);
    expect(agentSessionStore.getState().sessions[id]?.reveal).toBe(false);

    agentChatTabKind.onClose(id);
    expect(flows.closeAgentSession).toHaveBeenCalledWith(id);
  });
});
