// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  __resetExplicitlyClosedTerminalTabIdsForTests,
  consumeExplicitlyClosedTerminalTabId,
} from "./runtime/terminalCloseTombstones";
import { terminalSessionStore } from "./state/terminalSessionStore";

const mocks = vi.hoisted(() => ({
  closeSession: vi.fn(async (_input: { sessionId: string }) => undefined),
  clearAgentStatusForSession: vi.fn(),
  enqueueWorkspaceErrorNotice: vi.fn(),
}));

vi.mock("./daemon/daemonTerminalClient", () => ({
  terminalRpc: () => ({ closeSession: mocks.closeSession }),
}));
vi.mock("@renderer/domains/agent", () => ({ clearAgentStatusForSession: mocks.clearAgentStatusForSession }));
vi.mock("@renderer/domains/workspace", () => ({ enqueueWorkspaceErrorNotice: mocks.enqueueWorkspaceErrorNotice }));

import { closeTerminalSession, endTerminalSession } from "./terminalSessionFlows";

const initialState = terminalSessionStore.getState();

afterEach(() => {
  terminalSessionStore.setState(initialState, true);
  __resetExplicitlyClosedTerminalTabIdsForTests();
  vi.clearAllMocks();
});

describe("endTerminalSession", () => {
  it("removes the session and clears its agent status without calling the daemon", () => {
    terminalSessionStore.getState().add({ id: "a", workspaceId: "w1", title: "A", daemonSessionId: "d1" });

    endTerminalSession("a");

    expect(terminalSessionStore.getState().sessions).toEqual({});
    expect(mocks.clearAgentStatusForSession).toHaveBeenCalledWith("a");
    expect(mocks.closeSession).not.toHaveBeenCalled();
    expect(consumeExplicitlyClosedTerminalTabId("a")).toBe(false);
  });
});

describe("closeTerminalSession", () => {
  it("records a tombstone, closes the daemon session and ends the session", () => {
    terminalSessionStore.getState().add({ id: "a", workspaceId: "w1", title: "A", daemonSessionId: "d1" });

    closeTerminalSession("a");

    expect(mocks.closeSession).toHaveBeenCalledWith({ sessionId: "d1" });
    expect(terminalSessionStore.getState().sessions).toEqual({});
    expect(mocks.clearAgentStatusForSession).toHaveBeenCalledWith("a");
    expect(consumeExplicitlyClosedTerminalTabId("a")).toBe(true);
  });

  it("skips the daemon call while the session has no daemon id yet, but still records the tombstone", () => {
    terminalSessionStore.getState().add({ id: "a", workspaceId: "w1", title: "A" });

    closeTerminalSession("a");

    expect(mocks.closeSession).not.toHaveBeenCalled();
    expect(terminalSessionStore.getState().sessions).toEqual({});
    expect(consumeExplicitlyClosedTerminalTabId("a")).toBe(true);
  });

  it("reports a failed daemon close as a workspace error notice", async () => {
    terminalSessionStore.getState().add({ id: "a", workspaceId: "w1", title: "A", daemonSessionId: "d1" });
    mocks.closeSession.mockRejectedValueOnce(new Error("denied"));

    closeTerminalSession("a");
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mocks.enqueueWorkspaceErrorNotice).toHaveBeenCalledWith({
      title: "Failed to close terminal session",
      message: "Could not clean up terminal session d1: denied",
    });
  });
});
