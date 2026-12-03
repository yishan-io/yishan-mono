import { daemonInfoQueries } from "@renderer/domains/settings";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../../domains/session/state/sessionStore";
import { startDaemonIdentitySync } from "./daemonIdentitySync";

type StatusListener = (status: "connected" | "connecting" | "disconnected") => void;

const mocked = vi.hoisted(() => ({
  statusListeners: new Set<StatusListener>(),
  getDaemonInfo: vi.fn(),
}));

vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: {
    subscribeConnectionStatus: (listener: StatusListener) => {
      mocked.statusListeners.add(listener);
      return () => mocked.statusListeners.delete(listener);
    },
  },
}));
vi.mock("@renderer/transport/host/bridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/bridge")>()),
  getDesktopHostBridge: () => ({
    daemon: {
      getInfo: mocked.getDaemonInfo,
    },
  }),
}));

const connect = () => {
  for (const listener of mocked.statusListeners) listener("connected");
};

afterEach(() => {
  mocked.statusListeners.clear();
  vi.clearAllMocks();
  sessionStore.setState({ daemonId: undefined });
});

describe("startDaemonIdentitySync", () => {
  it("records the daemon identity each time the daemon connects", async () => {
    mocked.getDaemonInfo.mockResolvedValue({ daemonId: "daemon-2", version: "0.2.0", wsUrl: "ws://127.0.0.1:4243/ws" });
    const stop = startDaemonIdentitySync();

    connect();

    await vi.waitFor(() => expect(sessionStore.getState().daemonId).toBe("daemon-2"));
    expect(rendererQueryClient.getQueryData(daemonInfoQueries.info().queryKey)?.version).toBe("0.2.0");
    stop();
  });

  it("logs a failed read instead of dropping it", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocked.getDaemonInfo.mockRejectedValue(new Error("host unavailable"));
    const stop = startDaemonIdentitySync();

    connect();

    await vi.waitFor(() => expect(consoleError).toHaveBeenCalled());
    expect(sessionStore.getState().daemonId).toBeUndefined();
    stop();
  });
});
