// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { agentChatStore } from "../../state/agentChatStore";
import { agentChatTabKind, agentSubagentTabKind } from "./agentTabKinds";

afterEach(() => {
  cleanup();
  agentChatStore.setState({ sessionsByTabId: {} });
});

describe("agent tab kinds", () => {
  it("focuses the composer of a revealed chat but nothing in a sub-agent view", () => {
    expect(agentChatTabKind.focusTarget).toBe("agent-composer");
    expect(agentSubagentTabKind.focusTarget).toBeUndefined();
  });

  it("shows a spinner as the tab icon only while the chat's turn runs", () => {
    agentChatStore.getState().initSession("tab-1", "session-1");
    render(<span>{agentChatTabKind.renderIcon?.({ key: "tab-1", title: "Chat" })}</span>);
    expect(screen.queryByTestId("cli-spinner")).toBeNull();

    cleanup();
    act(() => {
      agentChatStore.getState().setSessionState("tab-1", "running");
    });
    render(<span>{agentChatTabKind.renderIcon?.({ key: "tab-1", title: "Chat" })}</span>);
    expect(screen.getByTestId("cli-spinner")).toBeTruthy();
  });
});
