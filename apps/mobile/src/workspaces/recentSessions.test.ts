import { describe, expect, it } from "vitest";

import { toRecentChats } from "@/workspaces/recentSessions";

describe("toRecentChats", () => {
  it("keeps ys and Claude Code chats in order and titles them by name, else by their first message", () => {
    const chats = toRecentChats([
      { agentKind: "claude", sessionId: "c1", timestamp: 3, name: "Fix login", previewText: "hi", cwd: "/w" },
      { agentKind: "ys", sessionId: "y1", timestamp: 2, previewText: "/skill:review the diff", cwd: "/w" },
      { agentKind: "codex", sessionId: "x1", timestamp: 1, cwd: "/w" },
      { agentKind: "ys", sessionId: "y2", timestamp: 0, cwd: "/w" },
    ]);
    expect(chats.map(({ kind, sessionId, title }) => [kind, sessionId, title])).toEqual([
      ["claude", "c1", "Fix login"],
      ["ys", "y1", "the diff"],
      ["ys", "y2", ""],
    ]);
  });

  it("tells which terminal runs a chat; a computer that does not say counts as not running", () => {
    const session = { agentKind: "claude", sessionId: "c1", timestamp: 1, cwd: "/w" };
    expect(toRecentChats([{ ...session, running: true, terminalId: "term-1" }])[0]).toMatchObject({
      isRunning: true,
      terminalId: "term-1",
    });
    expect(toRecentChats([{ ...session, running: true }])[0]).toMatchObject({ isRunning: true, terminalId: null });
    expect(toRecentChats([session])[0]).toMatchObject({ isRunning: false, terminalId: null });
  });
});
