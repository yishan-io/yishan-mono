// @vitest-environment jsdom
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({ pauseAutomation: vi.fn() }));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "automation.setStatus": mocked.pauseAutomation });
});

import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { sessionStore } from "../../../domains/session/state/sessionStore";
import { useAutomationActions, useIsAutomationBusy } from "./useAutomations";

const initialSessionState = sessionStore.getState();

function PauseButton() {
  const { pause } = useAutomationActions("a-1");
  return (
    <button type="button" onClick={() => pause.mutate()}>
      pause
    </button>
  );
}

function BusyFlag() {
  return <span>{useIsAutomationBusy("a-1") ? "busy" : "idle"}</span>;
}

afterEach(() => {
  sessionStore.setState(initialSessionState, true);
  cleanup();
  vi.clearAllMocks();
});

describe("useAutomationActions", () => {
  it("marks the automation busy in every view while an action is in flight", async () => {
    let finish: (automation: unknown) => void = () => {};
    mocked.pauseAutomation.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );

    renderWithQueryClient(
      <>
        <PauseButton />
        <BusyFlag />
      </>,
    );
    expect(screen.getByText("idle")).toBeTruthy();

    act(() => screen.getByText("pause").click());
    await waitFor(() => expect(screen.getByText("busy")).toBeTruthy());
    expect(mocked.pauseAutomation).toHaveBeenCalledWith({ automationId: "a-1", status: "paused" });

    await act(async () => finish({ id: "a-1", status: "paused" }));
    await waitFor(() => expect(screen.getByText("idle")).toBeTruthy());
  });
});
