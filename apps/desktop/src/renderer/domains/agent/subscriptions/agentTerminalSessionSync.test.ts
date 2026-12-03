// @vitest-environment jsdom

import { terminalSessionStore } from "@renderer/domains/terminal";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ clearAgentStatus: vi.fn() }));

vi.mock("../state/agentStatus", () => ({
  clearAgentStatus: mocks.clearAgentStatus,
}));

import { startAgentTerminalSessionSync } from "./agentTerminalSessionSync";

const initialState = terminalSessionStore.getState();

afterEach(() => {
  terminalSessionStore.setState(initialState, true);
  vi.clearAllMocks();
});

describe("agentTerminalSessionSync", () => {
  it("clears the agent status of a terminal session once it ends", () => {
    terminalSessionStore.getState().add({ id: "a", workspaceId: "w1", title: "A" });
    terminalSessionStore.getState().add({ id: "b", workspaceId: "w1", title: "B" });
    const stop = startAgentTerminalSessionSync();

    terminalSessionStore.getState().remove("a");

    expect(mocks.clearAgentStatus).toHaveBeenCalledTimes(1);
    expect(mocks.clearAgentStatus).toHaveBeenCalledWith("a");
    stop();
  });

  it("does nothing when a session is added or after teardown", () => {
    const stop = startAgentTerminalSessionSync();

    terminalSessionStore.getState().add({ id: "a", workspaceId: "w1", title: "A" });
    expect(mocks.clearAgentStatus).not.toHaveBeenCalled();

    stop();
    terminalSessionStore.getState().remove("a");
    expect(mocks.clearAgentStatus).not.toHaveBeenCalled();
  });
});
