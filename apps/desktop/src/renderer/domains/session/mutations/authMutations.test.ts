import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  startLogin: vi.fn(),
  logout: vi.fn(),
  requestJson: vi.fn(),
  clear: vi.fn(),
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
  return mockDaemonCalls({
    "app.logout": mocks.logout,
    "app.startLogin": mocks.startLogin,
    "app.finishLogin": mocks.finishLogin,
  });
});
vi.mock("@renderer/transport/host/bridge", () => ({ getDesktopHostBridge: () => mocks.host }));
vi.mock("@renderer/query/queryClient", () => ({ rendererQueryClient: { clear: mocks.clear } }));

vi.mock("@renderer/transport/rest/client", () => ({
  requestJson: mocks.requestJson,
  resetAuthExpiredState: vi.fn(),
}));

import { sessionStore } from "../state/sessionStore";
import { createFirstOrganization, login, logout } from "./authMutations";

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

    expect(sessionStore.getState().status).toBe("signed-in");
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

const user = { id: "user-1", email: "a@yishan.io", name: null, avatarUrl: null };

describe("logout", () => {
  it("forgets the account and cached data, even when the daemon fails", async () => {
    vi.spyOn(console, "warn").mockImplementationOnce(() => undefined);
    mocks.logout.mockRejectedValueOnce(new Error("daemon unavailable"));
    sessionStore.getState().setStatus("signed-in");
    sessionStore.getState().setAccount({ currentUser: user, organizations: [{ id: "org-1", name: "One" }] });

    await logout();

    expect(sessionStore.getState()).toMatchObject({ status: "signed-out", currentUser: null, organizations: [] });
    expect(mocks.clear).toHaveBeenCalled();
  });
});

describe("createFirstOrganization", () => {
  it("selects the organization the API created", async () => {
    mocks.requestJson.mockResolvedValueOnce({ organization: { id: "org-2", name: "Acme" } });
    sessionStore.getState().setAccount({ currentUser: user, organizations: [] });

    await createFirstOrganization("Acme");

    expect(mocks.requestJson).toHaveBeenCalledWith("/orgs", { method: "POST", body: { name: "Acme" } });
    expect(sessionStore.getState()).toMatchObject({ currentUser: user, selectedOrganizationId: "org-2" });
  });
});
