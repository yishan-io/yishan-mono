// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLoadWorkspaces } from "./useLoadWorkspaces";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  loaded: false,
  listener: undefined as ((status: string) => void) | undefined,
}));

vi.mock("@renderer/domains/workspace", () => ({
  refreshWorkspaceLists: () => mocks.refresh(),
  isProjectsLoaded: () => mocks.loaded,
}));
vi.mock("@renderer/domains/terminal", () => ({ loadTerminalSessions: vi.fn(async () => undefined) }));
vi.mock("@renderer/domains/agent", () => ({ restoreAgentChatSessionsFromDaemon: vi.fn(async () => undefined) }));
vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: {
    subscribeConnectionStatus: (listener: (status: string) => void) => {
      mocks.listener = listener;
      return () => {
        mocks.listener = undefined;
      };
    },
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.loaded = false;
});

describe("useLoadWorkspaces", () => {
  it("loads again when the daemon connects after a first load failed", async () => {
    mocks.refresh.mockRejectedValueOnce(new Error("failed to connect to daemon websocket"));
    mocks.refresh.mockImplementation(async () => {
      mocks.loaded = true;
    });

    const { result } = renderHook(() => useLoadWorkspaces());
    await waitFor(() => expect(result.current.error).toBe("failed to connect to daemon websocket"));

    act(() => mocks.listener?.("connected"));
    await waitFor(() => expect(result.current.error).toBeNull());
    expect(mocks.refresh).toHaveBeenCalledTimes(2);
  });

  it("does not load again on a connection once loaded", async () => {
    mocks.refresh.mockImplementation(async () => {
      mocks.loaded = true;
    });
    renderHook(() => useLoadWorkspaces());
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));

    act(() => mocks.listener?.("connected"));
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });
});
