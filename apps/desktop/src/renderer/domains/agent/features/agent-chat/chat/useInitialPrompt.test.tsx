// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../../../state/agentChatStore";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { useInitialPrompt } from "./useInitialPrompt";

const sendPrompt = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../../../runtime/agentChatBackend", () => ({ getAgentChatBackend: () => ({ sendPrompt }) }));

const initialSessions = agentSessionStore.getState();

function loaded(tabId: string, state: "idle" | "running") {
  agentChatStore.getState().initSession(tabId, "daemon-session");
  agentChatStore.setState((store) => ({
    sessionsByTabId: {
      ...store.sessionsByTabId,
      [tabId]: { ...store.sessionsByTabId[tabId], hasLoadedState: true, state } as never,
    },
  }));
}

afterEach(() => {
  cleanup();
  for (const id of Object.keys(agentSessionStore.getState().sessions)) agentChatStore.getState().removeSession(id);
  agentSessionStore.setState(initialSessions, true);
  vi.clearAllMocks();
});

describe("useInitialPrompt", () => {
  it("sends the first prompt once, when the started session waits for input", () => {
    const id = agentSessionStore.getState().open({ workspaceId: "w1", cwd: "/repo", initialPrompt: "Read it." });
    const view = renderHook(() => useInitialPrompt(id));
    expect(sendPrompt).not.toHaveBeenCalled();

    act(() => loaded(id, "running"));
    expect(sendPrompt).not.toHaveBeenCalled();
    act(() => loaded(id, "idle"));
    view.rerender();

    expect(sendPrompt).toHaveBeenCalledTimes(1);
    expect(sendPrompt).toHaveBeenCalledWith("daemon-session", "Read it.", []);
    expect(agentSessionStore.getState().sessions[id]?.initialPrompt).toBeUndefined();
  });
});
