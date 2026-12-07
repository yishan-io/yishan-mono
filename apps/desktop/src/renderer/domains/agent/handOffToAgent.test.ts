import { terminalSessionStore } from "@renderer/domains/terminal";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handOffToAgent } from "./handOffToAgent";
import { type AgentSession, agentSessionStore } from "./state/agentSessionStore";
import { composerInboxStore } from "./state/composerInboxStore";

const writes = vi.hoisted(() => [] as { sessionId: string; data: string | Uint8Array }[]);

vi.mock("@renderer/domains/terminal/runtime/sessionStream", () => ({
  writeTerminalInput: async (input: { sessionId: string; data: string | Uint8Array }) => {
    writes.push(input);
  },
}));

const initialSessions = agentSessionStore.getState();
const initialInbox = composerInboxStore.getState();
const initialTerminals = terminalSessionStore.getState();

afterEach(() => {
  agentSessionStore.setState(initialSessions, true);
  composerInboxStore.setState(initialInbox, true);
  terminalSessionStore.setState(initialTerminals, true);
  writes.length = 0;
});

function chat(id: string, patch: Partial<AgentSession> = {}): AgentSession {
  return { id, workspaceId: "ws", cwd: "/repo", title: id, view: "full", status: "live", ...patch };
}

describe("handOffToAgent", () => {
  it("pastes into the terminal tab's agent without pressing Enter, and shows the tab", () => {
    terminalSessionStore.setState({
      sessions: { "tab-1": { id: "tab-1", workspaceId: "ws", daemonSessionId: "pty-1", title: "claude" } },
    });

    handOffToAgent({ workspaceId: "ws", cwd: "/repo", text: "Fix CI", tabId: "tab-1", sessionId: "claude-1" });

    expect(writes).toEqual([{ sessionId: "pty-1", data: "\u001b[200~Fix CI\u001b[201~" }]);
    expect(terminalSessionStore.getState().sessions["tab-1"]?.shouldSelect).toBe(true);
    expect(composerInboxStore.getState().pending).toEqual({});
  });

  it("puts the text into the agent's chat when it is open, as pasted content", () => {
    agentSessionStore.setState({
      sessions: { other: chat("other"), mine: chat("mine") },
      viewedSessionIds: { other: true },
    });

    handOffToAgent({ workspaceId: "ws", cwd: "/repo", text: "a\n\nb", tabId: "closed-tab", sessionId: "mine" });

    expect(writes).toEqual([]);
    expect(composerInboxStore.getState().pending.mine).toEqual([
      { kind: "paste", id: expect.any(String), content: "a\n\nb", lineCount: 2 },
    ]);
  });

  it("falls back to the workspace's chat when the agent's chat is gone", () => {
    agentSessionStore.setState({ sessions: { shown: chat("shown") }, viewedSessionIds: { shown: true } });

    handOffToAgent({ workspaceId: "ws", cwd: "/repo", text: "x", sessionId: "ended-elsewhere" });

    expect(Object.keys(composerInboxStore.getState().pending)).toEqual(["shown"]);
  });
});
