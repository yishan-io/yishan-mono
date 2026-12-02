// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useDaemonConnectionMonitor } from "./useDaemonConnectionMonitor";

type StatusListener = (status: "connected" | "connecting" | "disconnected") => void;

const mocked = vi.hoisted(() => ({
  statusListeners: new Set<StatusListener>(),
  subscribeConnectionStatus: vi.fn((listener: StatusListener) => {
    mocked.statusListeners.add(listener);
    listener("connecting");
    return () => mocked.statusListeners.delete(listener);
  }),
}));

vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: {
    subscribeConnectionStatus: mocked.subscribeConnectionStatus,
  },
}));

describe("useDaemonConnectionMonitor", () => {
  afterEach(() => {
    mocked.statusListeners.clear();
    vi.clearAllMocks();
  });

  it("tracks connection status updates", () => {
    const { result } = renderHook(() => useDaemonConnectionMonitor());

    expect(result.current).toBe("connecting");
    act(() => {
      for (const listener of mocked.statusListeners) {
        listener("disconnected");
      }
    });

    expect(result.current).toBe("disconnected");
  });
});
