import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  startLogin: vi.fn(),
  finishLogin: vi.fn(),
  host: {
    apps: {
      openUrl: vi.fn(),
    },
    window: {
      focus: vi.fn(),
    },
    daemon: {
      restart: vi.fn(),
    },
  },
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "app.startLogin": mocks.startLogin, "app.finishLogin": mocks.finishLogin });
});
vi.mock("@renderer/transport/host/bridge", () => ({ getDesktopHostBridge: () => mocks.host }));
vi.mock("@renderer/query/queryClient", () => ({ rendererQueryClient: { clear: vi.fn() } }));

import { login } from "./authFlows";

describe("login", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.startLogin.mockResolvedValue({ authorizationUrl: "https://api.example.test/auth/google" });
    mocks.host.apps.openUrl.mockResolvedValue({ opened: true });
    mocks.host.daemon.restart.mockResolvedValue({ success: true });
  });

  it("opens the daemon's authorization URL and focuses the app when the login completes", async () => {
    mocks.finishLogin.mockResolvedValue({ accountChanged: false });

    await expect(login()).resolves.toEqual({ authenticated: true });

    expect(mocks.host.apps.openUrl).toHaveBeenCalledWith({ url: "https://api.example.test/auth/google" });
    expect(mocks.host.window.focus).toHaveBeenCalledOnce();
    expect(mocks.host.daemon.restart).not.toHaveBeenCalled();
  });

  it("restarts the daemon when the signed-in account changed", async () => {
    mocks.finishLogin.mockResolvedValue({ accountChanged: true });

    await expect(login()).resolves.toEqual({ authenticated: true });

    expect(mocks.host.daemon.restart).toHaveBeenCalledOnce();
  });

  it("fails without waiting when the browser cannot be opened", async () => {
    mocks.host.apps.openUrl.mockResolvedValue({ opened: false, reason: "open-failed" });

    const result = await login();

    expect(result.authenticated).toBe(false);
    expect(mocks.finishLogin).not.toHaveBeenCalled();
  });

  it("reports the daemon error when the login fails", async () => {
    mocks.finishLogin.mockRejectedValue(new Error("login timed out waiting for OAuth callback"));

    await expect(login()).resolves.toEqual({
      authenticated: false,
      error: "login timed out waiting for OAuth callback",
    });
  });
});
