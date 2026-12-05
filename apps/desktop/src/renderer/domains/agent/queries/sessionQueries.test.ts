import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sessionQueries } from "./sessionQueries";

const daemon = vi.hoisted(() => ({ ys: vi.fn() }));

vi.mock("@renderer/transport/daemon", () => mockDaemonCalls(() => ({ "agentSession.listSessions": daemon.ys })));

const list = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } }).fetchQuery(
    sessionQueries.history({ daemonId: null }, "/repo"),
  );

beforeEach(() => {
  daemon.ys.mockReset();
});

describe("sessionQueries.history", () => {
  it("lists the chats most recent first, with ISO timestamps", async () => {
    daemon.ys.mockResolvedValue({
      sessions: [
        { sessionId: "old", timestamp: Date.parse("2026-01-01T00:00:00.000Z"), cwd: "/repo" },
        { sessionId: "new", timestamp: Date.parse("2026-02-01T00:00:00.000Z"), name: "Fix it", cwd: "/repo" },
      ],
    });

    expect(await list()).toEqual([
      { sessionId: "new", timestamp: "2026-02-01T00:00:00.000Z", sessionName: "Fix it", cwd: "/repo" },
      { sessionId: "old", timestamp: "2026-01-01T00:00:00.000Z", cwd: "/repo" },
    ]);
  });

  it("fails when the list fails", async () => {
    daemon.ys.mockRejectedValue(new Error("unavailable"));
    await expect(list()).rejects.toThrow("unavailable");
  });
});
