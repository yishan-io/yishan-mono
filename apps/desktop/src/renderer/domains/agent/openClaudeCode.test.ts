import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { terminalSessionStore } from "@renderer/domains/terminal";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openClaudeChatInTerminal, openClaudeCode } from "./openClaudeCode";
import { claudePreference } from "./queries/claudePreference";
import { agentChatStore } from "./state/agentChatStore";
import { type AgentSession, agentSessionStore } from "./state/agentSessionStore";

const backend = vi.hoisted(() => ({ stop: vi.fn(async (_id: string) => {}) }));

vi.mock("./runtime/agentChatBackend", () => ({ getAgentChatBackend: () => backend }));

const initialSessions = agentSessionStore.getState();
const initialChats = agentChatStore.getState();
const initialTerminals = terminalSessionStore.getState();

afterEach(() => {
  agentSessionStore.setState(initialSessions, true);
  agentChatStore.setState(initialChats, true);
  terminalSessionStore.setState(initialTerminals, true);
  backend.stop.mockClear();
});

const terminals = () => Object.values(terminalSessionStore.getState().sessions);

describe("openClaudeCode", () => {
  it("opens a Claude chat by default", async () => {
    seedPreference(claudePreference);

    await openClaudeCode({ workspaceId: "ws", cwd: "/repo", title: "Claude Code", sessionId: "c1" });

    expect(agentSessionStore.getState().sessions.c1).toMatchObject({ agent: "claude", workspaceId: "ws" });
    expect(terminals()).toEqual([]);
  });

  it("opens Claude Code in a terminal when the user chose that", async () => {
    seedPreference(claudePreference, { openIn: "terminal" });

    await openClaudeCode({ workspaceId: "ws", cwd: "/repo", title: "Claude Code" });
    await openClaudeCode({ workspaceId: "ws", cwd: "/repo", title: "Old", sessionId: "c1" });

    expect(agentSessionStore.getState().sessions).toEqual({});
    expect(terminals().map((tab) => [tab.launchCommand, tab.agentKind])).toEqual([
      ["claude", "claude"],
      ["claude --resume c1", "claude"],
    ]);
  });

  it("opens the other way when asked to", async () => {
    seedPreference(claudePreference, { openIn: "terminal" });

    await openClaudeCode({ workspaceId: "ws", cwd: "/repo", title: "Old", sessionId: "c1", openIn: "chat" });

    expect(agentSessionStore.getState().sessions.c1?.agent).toBe("claude");
  });
});

describe("openClaudeChatInTerminal", () => {
  function chat(id: string, patch: Partial<AgentSession> = {}): AgentSession {
    return { id, workspaceId: "ws", cwd: "/repo", title: "Fix CI", view: "full", status: "live", ...patch };
  }

  it("stops the chat, then resumes its session in a terminal tab", async () => {
    agentSessionStore.setState({ sessions: { c1: chat("c1", { agent: "claude" }) } });
    agentChatStore.setState({ sessionsByTabId: { c1: { messages: [{ id: "m1" }] } } } as never);

    await openClaudeChatInTerminal("c1");

    expect(backend.stop).toHaveBeenCalledWith("c1");
    expect(agentSessionStore.getState().sessions.c1).toBeUndefined();
    expect(terminals()).toEqual([
      expect.objectContaining({ workspaceId: "ws", title: "Fix CI", launchCommand: "claude --resume c1" }),
    ]);
  });

  it("starts a new terminal session for a chat with nothing said yet", async () => {
    agentSessionStore.setState({ sessions: { c1: chat("c1", { agent: "claude" }) } });

    await openClaudeChatInTerminal("c1");

    expect(terminals()).toEqual([expect.objectContaining({ launchCommand: "claude" })]);
  });

  it("leaves a Yishan agent chat alone", async () => {
    agentSessionStore.setState({ sessions: { y1: chat("y1") } });

    await openClaudeChatInTerminal("y1");

    expect(backend.stop).not.toHaveBeenCalled();
    expect(agentSessionStore.getState().sessions.y1).toBeDefined();
  });
});
