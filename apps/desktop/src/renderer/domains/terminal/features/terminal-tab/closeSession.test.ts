// @vitest-environment jsdom

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { resetClosedSessionsForTests, takeClosedSession } from "../../state/closedSessions";
import { terminalSessionStore } from "../../state/terminalSessionStore";

const mocks = vi.hoisted(() => ({
  closeSession: vi.fn(async (_input: { sessionId: string }) => undefined),
  showToast: vi.fn(),
}));

vi.mock("../../daemon/daemonTerminalClient", () => ({
  closeDaemonTerminalSession: mocks.closeSession,
}));
vi.mock("@renderer/toast/toastStore", () => ({ showToast: mocks.showToast }));

import { closeSession } from "./closeSession";

const initialState = terminalSessionStore.getState();

beforeAll(async () => {
  const { initI18n, i18n } = await import("@renderer/i18n");
  await initI18n();
  await i18n.changeLanguage("en");
});

afterEach(() => {
  terminalSessionStore.setState(initialState, true);
  resetClosedSessionsForTests();
  vi.clearAllMocks();
});

describe("closeSession", () => {
  it("records that it was closed, closes the daemon session and ends the session", () => {
    terminalSessionStore.getState().add({ id: "a", workspaceId: "w1", title: "A", daemonSessionId: "d1" });

    closeSession("a");

    expect(mocks.closeSession).toHaveBeenCalledWith({ sessionId: "d1" });
    expect(terminalSessionStore.getState().sessions).toEqual({});
    expect(takeClosedSession("a")).toBe(true);
  });

  it("skips the daemon call while the session has no daemon id yet, but still remembers that it was closed", () => {
    terminalSessionStore.getState().add({ id: "a", workspaceId: "w1", title: "A" });

    closeSession("a");

    expect(mocks.closeSession).not.toHaveBeenCalled();
    expect(terminalSessionStore.getState().sessions).toEqual({});
    expect(takeClosedSession("a")).toBe(true);
  });

  it("reports a failed daemon close as a workspace error notice", async () => {
    terminalSessionStore.getState().add({ id: "a", workspaceId: "w1", title: "A", daemonSessionId: "d1" });
    mocks.closeSession.mockRejectedValueOnce(new Error("denied"));

    closeSession("a");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mocks.showToast).toHaveBeenCalledWith({
      severity: "error",
      title: "Failed to close terminal session",
      message: "Could not clean up terminal session d1: denied",
    });
  });
});
