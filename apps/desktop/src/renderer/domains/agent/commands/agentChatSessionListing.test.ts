import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAgentChatSessionHistory, listActiveAgentChatSessions } from "./agentChatSessionListing";

const mocks = vi.hoisted(() => ({
  listPiSessions: vi.fn(),
  listActivePiSessions: vi.fn(),
  listAgentSessions: vi.fn(),
  listActiveAgentSessions: vi.fn(),
}));

vi.mock("../daemon/daemonAgentProcedures", () => ({
  listPiSessions: mocks.listPiSessions,
  listActivePiSessions: mocks.listActivePiSessions,
}));

vi.mock("../daemon/daemonAgentSessionProcedures", () => ({
  listAgentSessions: mocks.listAgentSessions,
  listActiveAgentSessions: mocks.listActiveAgentSessions,
}));

afterEach(() => vi.clearAllMocks());

describe("agentChatSessionListing", () => {
  it("lists both agents' stored sessions together, most recent first", async () => {
    mocks.listPiSessions.mockResolvedValue([
      { sessionId: "pi-old", timestamp: "2026-11-01T00:00:00.000Z", cwd: "/repo" },
      { sessionId: "pi-new", timestamp: "2026-11-20T00:00:00.000Z", cwd: "/repo" },
    ]);
    mocks.listAgentSessions.mockResolvedValue([
      {
        sessionId: "ys-1",
        timestamp: Date.parse("2026-11-10T00:00:00.000Z"),
        name: "Named",
        previewText: "hi",
        cwd: "/repo",
      },
    ]);
    const sessions = await fetchAgentChatSessionHistory("/repo");
    expect(sessions.map((session) => session.sessionId)).toEqual(["pi-new", "ys-1", "pi-old"]);
    expect(sessions[1]).toEqual({
      sessionId: "ys-1",
      timestamp: "2026-11-10T00:00:00.000Z",
      previewText: "hi",
      sessionName: "Named",
      cwd: "/repo",
      runtime: "ys",
    });
    expect(sessions[0]?.runtime).toBeUndefined();
  });

  it("still lists one agent's sessions when the other fails, and fails when both do", async () => {
    mocks.listPiSessions.mockResolvedValue([{ sessionId: "pi-1", timestamp: "2026-11-01T00:00:00.000Z" }]);
    mocks.listAgentSessions.mockRejectedValue(new Error("old daemon"));
    expect((await fetchAgentChatSessionHistory("/repo")).map((session) => session.sessionId)).toEqual(["pi-1"]);
    mocks.listPiSessions.mockRejectedValue(new Error("down"));
    await expect(fetchAgentChatSessionHistory("/repo")).rejects.toThrow("down");
  });

  it("lists open sessions of both agents, leaving out Yishan agent child sessions", async () => {
    mocks.listActivePiSessions.mockResolvedValue([{ sessionId: "pi-1", tabId: "t1", workspaceId: "w", cwd: "/repo" }]);
    mocks.listActiveAgentSessions.mockResolvedValue([
      { sessionId: "ys-1", tabId: "t2", workspaceId: "w", cwd: "/repo" },
      { sessionId: "ys-child", tabId: "t2", workspaceId: "w", cwd: "/repo", parentSessionId: "ys-1" },
    ]);
    expect(await listActiveAgentChatSessions()).toEqual([
      { sessionId: "pi-1", tabId: "t1", workspaceId: "w", cwd: "/repo" },
      { sessionId: "ys-1", tabId: "t2", workspaceId: "w", cwd: "/repo", runtime: "ys" },
    ]);
  });
});
