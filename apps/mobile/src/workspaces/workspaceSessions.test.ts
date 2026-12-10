import { describe, expect, it } from "vitest";

import {
  type WorkspaceSession,
  orderSessions,
  toTerminalSessions,
  toYsSessions,
  workspaceStatus,
} from "@/workspaces/workspaceSessions";

const active = (overrides: Partial<Parameters<typeof toYsSessions>[0][number]> = {}) => ({
  sessionId: "s1",
  agent: "ys",
  tabId: "s1",
  workspaceId: "w1",
  cwd: "/w1",
  status: "idle",
  ...overrides,
});

const terminal = (overrides: Partial<Parameters<typeof toTerminalSessions>[0][number]> = {}) => ({
  sessionId: "t1",
  workspaceId: "w1",
  pid: 1,
  status: "running",
  ...overrides,
});

const session = (key: string, status: WorkspaceSession["status"] = "idle"): WorkspaceSession => ({
  key,
  kind: "ys",
  surface: "chat",
  sessionId: key,
  workspaceId: "w1",
  title: key,
  status,
});

describe("toYsSessions", () => {
  it("keeps the user's chats with their status, leaving out subagents and scheduled runs", () => {
    const sessions = toYsSessions([
      active({ name: "List page", status: "waiting" }),
      active({ sessionId: "child", parentSessionId: "s1", status: "running" }),
      active({ sessionId: "job", scheduled: true }),
      active({ sessionId: "s2", status: "running" }),
    ]);
    expect(sessions.map(({ key, title, status }) => ({ key, title, status }))).toEqual([
      { key: "ys:s1", title: "List page", status: "waiting" },
      { key: "ys:s2", title: "", status: "working" },
    ]);
  });

  it("makes a Claude Code chat a Claude tab shown as a chat", () => {
    const [claude] = toYsSessions([active({ sessionId: "c1", agent: "claude" })]);
    expect(claude).toMatchObject({ key: "ys:c1", kind: "claude", surface: "chat" });
  });
});

describe("toTerminalSessions", () => {
  it("makes Claude Code a Claude tab and reads its agent's turn", () => {
    const [claude, shell, done] = toTerminalSessions([
      terminal({ agentKind: "claude", agentStatus: "waiting" }),
      terminal({ sessionId: "t2", title: "bun run dev" }),
      terminal({ sessionId: "t3", status: "exited", agentKind: "claude", agentStatus: "working" }),
    ]);
    expect(claude).toMatchObject({ key: "terminal:t1", kind: "claude", title: "claude", status: "waiting" });
    expect(shell).toMatchObject({ kind: "terminal", title: "bun run dev", status: "idle" });
    expect(done).toMatchObject({ status: "exited" });
  });
});

describe("orderSessions", () => {
  it("puts the stored order first and new sessions after it", () => {
    const ordered = orderSessions([session("a"), session("b"), session("c")], ["c", "gone", "a"]);
    expect(ordered.map((entry) => entry.key)).toEqual(["c", "a", "b"]);
  });
});

describe("workspaceStatus", () => {
  it("works when any session works, else waits when one waits", () => {
    expect(workspaceStatus([session("a", "waiting"), session("b", "working")])).toBe("working");
    expect(workspaceStatus([session("a", "waiting"), session("b", "idle")])).toBe("waiting");
    expect(workspaceStatus([])).toBe("idle");
  });
});
