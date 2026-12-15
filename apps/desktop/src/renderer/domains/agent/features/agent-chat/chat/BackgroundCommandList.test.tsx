// @vitest-environment jsdom

import { renderWithAppTheme } from "@renderer/testing/renderWithAppTheme";
import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentChatStore } from "../../../state/agentChatStore";
import { BackgroundCommandList } from "./BackgroundCommandList";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const TAB = "tab-1";
const initialState = agentChatStore.getState();

beforeEach(() => {
  agentChatStore.getState().initSession(TAB, "session-1");
});

afterEach(() => {
  cleanup();
  agentChatStore.setState(initialState, true);
});

describe("BackgroundCommandList", () => {
  it("lists the running background commands, and drops one when it ends", () => {
    const command = { taskId: "b1", toolCallId: "call-1", description: "Sleep 300 seconds" };
    agentChatStore.getState().putBackgroundCommand(TAB, { ...command, status: "running" });
    agentChatStore
      .getState()
      .putBackgroundCommand(TAB, { ...command, taskId: "b2", toolCallId: "call-2", status: "completed" });
    renderWithAppTheme(<BackgroundCommandList tabId={TAB} />);
    expect(screen.getByText("Sleep 300 seconds")).toBeTruthy();
    expect(screen.getAllByText("Sleep 300 seconds")).toHaveLength(1);

    act(() => agentChatStore.getState().putBackgroundCommand(TAB, { ...command, status: "stopped" }));
    expect(screen.queryByTestId("background-command-list")).toBeNull();
  });
});
