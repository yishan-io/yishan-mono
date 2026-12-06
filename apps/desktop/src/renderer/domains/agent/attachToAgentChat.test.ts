import { afterEach, describe, expect, it } from "vitest";
import { attachToAgentChat, pickAgentChat } from "./attachToAgentChat";
import { type AgentSession, agentSessionStore } from "./state/agentSessionStore";
import { composerInboxStore } from "./state/composerInboxStore";

const initialSessions = agentSessionStore.getState();
const initialInbox = composerInboxStore.getState();

afterEach(() => {
  agentSessionStore.setState(initialSessions, true);
  composerInboxStore.setState(initialInbox, true);
});

function chat(id: string, patch: Partial<AgentSession> = {}): AgentSession {
  return { id, workspaceId: "ws", cwd: "/repo", title: id, view: "full", status: "live", ...patch };
}

function sessionsOf(...chats: AgentSession[]): Record<string, AgentSession> {
  return Object.fromEntries(chats.map((session) => [session.id, session]));
}

describe("pickAgentChat", () => {
  it("prefers a chat on screen over one seen later", () => {
    const sessions = sessionsOf(chat("shown"), chat("recent"));
    const picked = pickAgentChat(
      { sessions, viewedSessionIds: { shown: true }, lastViewedAt: { shown: 1, recent: 5 } },
      "ws",
    );
    expect(picked?.id).toBe("shown");
  });

  it("takes the chat seen last when none is on screen, else the newest", () => {
    const sessions = sessionsOf(chat("old"), chat("seen"), chat("newest"));
    expect(pickAgentChat({ sessions, viewedSessionIds: {}, lastViewedAt: { seen: 3, old: 1 } }, "ws")?.id).toBe("seen");
    expect(pickAgentChat({ sessions, viewedSessionIds: {}, lastViewedAt: {} }, "ws")?.id).toBe("newest");
  });

  it("skips other workspaces, sub-agent and scheduled views, and ended chats", () => {
    const sessions = sessionsOf(
      chat("elsewhere", { workspaceId: "other" }),
      chat("child", { view: "subagent" }),
      chat("job", { view: "scheduled" }),
      chat("ended", { status: "ended" }),
    );
    expect(pickAgentChat({ sessions, viewedSessionIds: {}, lastViewedAt: {} }, "ws")).toBeUndefined();
  });
});

describe("attachToAgentChat", () => {
  const element = { kind: "element" as const, label: "button.save", content: "Element `button.save`" };

  it("puts the attachments in a chat on screen without selecting its tab", () => {
    agentSessionStore.setState({ sessions: sessionsOf(chat("shown")), viewedSessionIds: { shown: true } });

    expect(attachToAgentChat({ workspaceId: "ws", cwd: "/repo", attachments: [element] })).toBe("shown");

    expect(composerInboxStore.getState().pending.shown).toEqual([{ ...element, id: expect.any(String) }]);
    expect(agentSessionStore.getState().sessions.shown?.shouldSelect).toBeUndefined();
  });

  it("selects a chat that is not on screen", () => {
    agentSessionStore.setState({ sessions: sessionsOf(chat("hidden")) });

    attachToAgentChat({ workspaceId: "ws", cwd: "/repo", attachments: [element] });

    expect(agentSessionStore.getState().sessions.hidden?.shouldSelect).toBe(true);
    expect(composerInboxStore.getState().pending.hidden).toHaveLength(1);
  });

  it("opens a new chat in the workspace when it has none", () => {
    const id = attachToAgentChat({ workspaceId: "ws", cwd: "/repo", attachments: [element] });

    expect(agentSessionStore.getState().sessions[id]).toMatchObject({ workspaceId: "ws", cwd: "/repo", fresh: true });
    expect(composerInboxStore.getState().pending[id]).toHaveLength(1);
  });
});
