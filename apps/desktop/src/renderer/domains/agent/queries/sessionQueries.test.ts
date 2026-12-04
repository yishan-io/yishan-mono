import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sessionQueries } from "./sessionQueries";

const daemon = vi.hoisted(() => ({ pi: vi.fn(), ys: vi.fn() }));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({ "pi.listSessions": daemon.pi, "agentSession.listSessions": daemon.ys })),
);

const list = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } }).fetchQuery(
    sessionQueries.history({ userId: null, daemonId: null, organizationId: null }, "/repo"),
  );

beforeEach(() => {
  daemon.pi.mockReset();
  daemon.ys.mockReset();
});

describe("sessionQueries.history", () => {
  it("lists the chats of both agents, most recent first", async () => {
    daemon.pi.mockResolvedValue([
      { sessionId: "old", timestamp: "2026-01-01T00:00:00.000Z" },
      { sessionId: "new", timestamp: "2026-03-01T00:00:00.000Z" },
    ]);
    daemon.ys.mockResolvedValue({
      sessions: [{ sessionId: "ys", timestamp: Date.parse("2026-02-01T00:00:00.000Z"), name: "Fix it", cwd: "/repo" }],
    });

    expect(await list()).toEqual([
      { sessionId: "new", timestamp: "2026-03-01T00:00:00.000Z", agent: "pi" },
      { sessionId: "ys", timestamp: "2026-02-01T00:00:00.000Z", sessionName: "Fix it", cwd: "/repo", agent: "ys" },
      { sessionId: "old", timestamp: "2026-01-01T00:00:00.000Z", agent: "pi" },
    ]);
  });

  it("keeps one agent's chats when the other's list fails, and fails when both do", async () => {
    daemon.pi.mockRejectedValue(new Error("pi is not installed"));
    daemon.ys.mockResolvedValue({ sessions: [{ sessionId: "ys", timestamp: 1, cwd: "/repo" }] });
    expect(await list()).toMatchObject([{ sessionId: "ys", agent: "ys" }]);

    daemon.ys.mockRejectedValue(new Error("unavailable"));
    await expect(list()).rejects.toThrow("pi is not installed");
  });
});
