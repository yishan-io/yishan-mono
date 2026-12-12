import type {
  AgentSessionActive,
  RecentSession,
  SessionSummary,
  WorkspaceRecord,
} from "@yishan-io/core/daemon/generated";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({ call: vi.fn(), selectTab: vi.fn(), openSession: vi.fn() }));

vi.mock("@/connection/connectionActions", () => ({ getDaemonClient: () => ({ call: mocked.call }) }));
vi.mock("@/ids/generateId", () => ({ generateId: () => "tab-1" }));
vi.mock("@/workspaces/workspaceActions", () => ({
  selectTab: mocked.selectTab,
  forgetTab: vi.fn(),
  openSession: mocked.openSession,
}));

const { queryClient } = await import("@/queryClient");
const { ClaudeSessionInUseError } = await import("./errors");
const { openRecentChat } = await import("./recentSessionActions");
const { toRecentChats } = await import("./recentSessions");

const workspace = { id: "ws-1", localPath: "/code/app" } as WorkspaceRecord;
const recent = (agentKind: string, extra: Partial<RecentSession> = {}): RecentSession => ({
  agentKind,
  sessionId: "s1",
  timestamp: 1,
  cwd: "/code/app",
  ...extra,
});

/** What the computer answers; `starts` lets a test make the start fail. */
let computer: {
  active: Partial<AgentSessionActive>[];
  terminals: Partial<SessionSummary>[];
  recent: RecentSession[];
  openIn: string;
  start: () => unknown;
};

const open = async (session: RecentSession) => {
  for (const chat of toRecentChats([session])) await openRecentChat("node", workspace, chat);
};
const calls = (method: string) => mocked.call.mock.calls.filter(([name]) => name === method);

beforeEach(() => {
  queryClient.clear();
  computer = { active: [], terminals: [], recent: [], openIn: "chat", start: () => ({}) };
  mocked.selectTab.mockReset();
  mocked.openSession.mockReset();
  mocked.call.mockReset().mockImplementation(async (method: string) => {
    if (method === "agentSession.listActive") return { sessions: computer.active };
    if (method === "terminal.listSessions") return computer.terminals;
    if (method === "agent.listRecentSessions") return { sessions: computer.recent };
    if (method === "preferences.get") return { found: true, value: { openIn: computer.openIn } };
    if (method === "agentSession.start") return computer.start();
    if (method === "terminal.start") return { sessionId: "term-9" };
    return {};
  });
});

describe("openRecentChat", () => {
  it("continues a ys session under its own id", async () => {
    await open(recent("ys"));
    expect(calls("agentSession.start")).toEqual([
      ["agentSession.start", expect.objectContaining({ sessionId: "s1", workspaceId: "ws-1", cwd: "/code/app" })],
    ]);
    expect(calls("agentSession.start")[0]?.[1]).not.toHaveProperty("agent");
    expect(mocked.selectTab).toHaveBeenCalledWith("node", "ws-1", "ys:s1");
  });

  it("continues a Claude Code session as a chat by default", async () => {
    computer.recent = [recent("claude")];
    await open(recent("claude"));
    expect(calls("agentSession.start")[0]?.[1]).toMatchObject({ sessionId: "s1", agent: "claude" });
    expect(calls("terminal.start")).toEqual([]);
    expect(mocked.selectTab).toHaveBeenCalledWith("node", "ws-1", "ys:s1");
  });

  it("resumes a Claude Code session in a terminal when the desktop's setting says so", async () => {
    computer.openIn = "terminal";
    await open(recent("claude"));
    expect(calls("agentSession.start")).toEqual([]);
    expect(calls("terminal.send")).toEqual([
      ["terminal.send", { sessionId: "term-9", input: "exec claude --resume s1\r" }],
    ]);
    expect(mocked.selectTab).toHaveBeenCalledWith("node", "ws-1", "terminal:term-9");
  });

  it.each(["ys", "claude"])("shows a %s session that is open as a chat instead of starting it again", async (agent) => {
    computer.active = [{ sessionId: "s1", agent, workspaceId: "ws-2", status: "idle" }];
    await open(recent(agent));
    expect(calls("agentSession.start")).toEqual([]);
    expect(calls("terminal.start")).toEqual([]);
    expect(mocked.openSession).toHaveBeenCalledWith("node", "ws-2", "ys:s1");
  });

  it("shows the terminal that runs a Claude Code session now, even when the shown list is older", async () => {
    computer.terminals = [{ sessionId: "term-1", workspaceId: "ws-1", status: "running" }];
    computer.recent = [recent("claude", { running: true, terminalId: "term-1" })];
    await open(recent("claude"));
    expect(calls("agentSession.start")).toEqual([]);
    expect(calls("terminal.start")).toEqual([]);
    expect(mocked.openSession).toHaveBeenCalledWith("node", "ws-1", "terminal:term-1");
  });

  it("never starts a second process for a Claude Code session that runs outside Yishan", async () => {
    computer.recent = [recent("claude", { running: true })];
    await expect(open(recent("claude"))).rejects.toThrow(ClaudeSessionInUseError);
    computer.openIn = "terminal";
    await expect(open(recent("claude"))).rejects.toThrow(ClaudeSessionInUseError);
    expect(calls("agentSession.start")).toEqual([]);
    expect(calls("terminal.start")).toEqual([]);
  });

  it("shows the chat another client opened at the same moment", async () => {
    computer.start = () => {
      throw Object.assign(new Error("already open"), { data: { reason: "SESSION_EXISTS" } });
    };
    await open(recent("claude"));
    expect(mocked.selectTab).toHaveBeenCalledWith("node", "ws-1", "ys:s1");
  });

  it("reports a session that could not start and shows no tab", async () => {
    computer.start = () => {
      throw new Error("claude was not found");
    };
    await expect(open(recent("ys"))).rejects.toThrow("claude was not found");
    expect(mocked.selectTab).not.toHaveBeenCalled();
  });
});
