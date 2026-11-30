// @vitest-environment jsdom

import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { useAgentChatViewed } from "./useAgentChatViewed";

const initialState = agentSessionStore.getState();
const viewed = () => agentSessionStore.getState().viewedSessionIds;

afterEach(() => {
  cleanup();
  agentSessionStore.setState(initialState, true);
  vi.restoreAllMocks();
});

describe("useAgentChatViewed", () => {
  it("marks the chat viewed while it is on screen in a focused visible window", () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const view = renderHook(({ active }) => useAgentChatViewed("chat-1", active), { initialProps: { active: true } });

    expect(viewed()).toEqual({ "chat-1": true });

    vi.spyOn(document, "hasFocus").mockReturnValue(false);
    window.dispatchEvent(new Event("blur"));
    expect(viewed()).toEqual({});

    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    window.dispatchEvent(new Event("focus"));
    expect(viewed()).toEqual({ "chat-1": true });

    view.rerender({ active: false });
    expect(viewed()).toEqual({});
  });

  it("does not mark a chat viewed while its tab is in the background", () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);

    renderHook(() => useAgentChatViewed("chat-1", false));

    expect(viewed()).toEqual({});
  });

  it("clears the mark when the view unmounts", () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    const view = renderHook(() => useAgentChatViewed("chat-1", true));
    expect(viewed()).toEqual({ "chat-1": true });

    view.unmount();

    expect(viewed()).toEqual({});
  });
});
