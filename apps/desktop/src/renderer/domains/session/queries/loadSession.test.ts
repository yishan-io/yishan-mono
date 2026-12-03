import { rendererQueryClient } from "@renderer/query/queryClient";
import { RestApiError } from "@renderer/transport/rest/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sessionStore } from "../state/sessionStore";
import { loadSession } from "./loadSession";

const mocks = vi.hoisted(() => ({ checkAuthStatus: vi.fn(), requestJson: vi.fn() }));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "app.checkAuthStatus": mocks.checkAuthStatus });
});
vi.mock("@renderer/transport/rest/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/rest/client")>()),
  requestJson: mocks.requestJson,
}));

const initialSessionState = sessionStore.getState();
const user = { id: "user-1", email: "a@yishan.io", name: null, avatarUrl: null };
const organizations = [{ id: "org-1", name: "One" }];

beforeEach(() => {
  mocks.checkAuthStatus.mockResolvedValue({ authenticated: true });
  mocks.requestJson.mockImplementation(async (path: string) => (path === "/me" ? { user } : { organizations }));
});

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  rendererQueryClient.clear();
  sessionStore.setState(initialSessionState, true);
});

describe("loadSession", () => {
  it("loads the signed-in user and their organizations", async () => {
    await loadSession();

    expect(sessionStore.getState()).toMatchObject({
      status: "signed-in",
      currentUser: user,
      organizations,
      selectedOrganizationId: "org-1",
    });
  });

  it("stops at signed out without asking the API", async () => {
    mocks.checkAuthStatus.mockResolvedValue({ authenticated: false });

    await loadSession();

    expect(sessionStore.getState().status).toBe("signed-out");
    expect(mocks.requestJson).not.toHaveBeenCalled();
  });

  it("counts a failed check as signed out", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    mocks.checkAuthStatus.mockRejectedValue(new Error("daemon unavailable"));

    await loadSession();

    expect(sessionStore.getState().status).toBe("signed-out");
  });

  it("does not ask the daemon again after a login", async () => {
    sessionStore.getState().setStatus("signed-in");

    await loadSession();

    expect(mocks.checkAuthStatus).not.toHaveBeenCalled();
    expect(sessionStore.getState().currentUser).toEqual(user);
  });

  it("signs out and drops cached data when the API refuses the token", async () => {
    rendererQueryClient.setQueryData(["cached"], 1);
    mocks.requestJson.mockRejectedValue(new RestApiError("unauthorized", 401));

    await loadSession();

    expect(sessionStore.getState().status).toBe("signed-out");
    expect(rendererQueryClient.getQueryData(["cached"])).toBeUndefined();
  });

  it("stays signed in and reports any other failure", async () => {
    mocks.requestJson.mockRejectedValue(new Error("offline"));

    await expect(loadSession()).rejects.toThrow("offline");

    expect(sessionStore.getState()).toMatchObject({ status: "signed-in", currentUser: null });
  });

  it("ignores an answer that arrives after a sign-out", async () => {
    sessionStore.getState().setStatus("signed-in");
    const loading = loadSession();
    sessionStore.getState().signOut();
    await loading;

    expect(sessionStore.getState().currentUser).toBeNull();
  });
});
