import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sessionQueries } from "./sessionQueries";

const daemon = vi.hoisted(() => ({ recent: vi.fn() }));

vi.mock("@renderer/transport/daemon", () => mockDaemonCalls(() => ({ "agent.listRecentSessions": daemon.recent })));

const listRecent = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } }).fetchQuery(
    sessionQueries.recent({ daemonId: null }, "/repo", 5),
  );

beforeEach(() => {
  daemon.recent.mockReset();
});

describe("sessionQueries.recent", () => {
  it("lists the daemon's merged chats of both agents, in its order, with ISO timestamps", async () => {
    daemon.recent.mockResolvedValue({
      sessions: [
        {
          agentKind: "claude",
          sessionId: "cc-2",
          timestamp: Date.parse("2026-01-03T00:00:00.000Z"),
          name: "Fix",
          cwd: "/repo",
        },
        { agentKind: "ys", sessionId: "ys-1", timestamp: Date.parse("2026-01-02T00:00:00.000Z"), cwd: "/repo" },
      ],
    });

    expect(await listRecent()).toEqual([
      {
        agentKind: "claude",
        sessionId: "cc-2",
        timestamp: "2026-01-03T00:00:00.000Z",
        sessionName: "Fix",
        cwd: "/repo",
      },
      { agentKind: "ys", sessionId: "ys-1", timestamp: "2026-01-02T00:00:00.000Z", cwd: "/repo" },
    ]);
    expect(daemon.recent).toHaveBeenCalledWith({ cwd: "/repo", limit: 5 });
  });

  it("leaves out sessions of an agent it cannot reopen", async () => {
    daemon.recent.mockResolvedValue({
      sessions: [{ agentKind: "codex", sessionId: "x", timestamp: 0, cwd: "/repo" }],
    });

    expect(await listRecent()).toEqual([]);
  });

  it("fails when the list fails", async () => {
    daemon.recent.mockRejectedValue(new Error("unavailable"));
    await expect(listRecent()).rejects.toThrow("unavailable");
  });
});
