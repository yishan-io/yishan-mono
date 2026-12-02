// @vitest-environment jsdom
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocked = vi.hoisted(() => ({ pauseScheduledJob: vi.fn() }));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "scheduledJob.pause": mocked.pauseScheduledJob });
});

import { sessionStore } from "../../../domains/session/state/sessionStore";
import { renderWithQueryClient } from "../../../testUtils/renderWithQueryClient";
import { useIsScheduledJobBusy, useScheduledJobActions } from "./useScheduledJobs";

const initialSessionState = sessionStore.getState();

function PauseButton() {
  const { pause } = useScheduledJobActions("job-1");
  return (
    <button type="button" onClick={() => pause.mutate()}>
      pause
    </button>
  );
}

function BusyFlag() {
  return <span>{useIsScheduledJobBusy("job-1") ? "busy" : "idle"}</span>;
}

afterEach(() => {
  sessionStore.setState(initialSessionState, true);
  cleanup();
  vi.clearAllMocks();
});

describe("useScheduledJobActions", () => {
  it("marks the job busy in every view while an action is in flight", async () => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    let finish: (job: unknown) => void = () => {};
    mocked.pauseScheduledJob.mockReturnValue(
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
    expect(mocked.pauseScheduledJob).toHaveBeenCalledWith({ organizationId: "org-1", jobId: "job-1" });

    await act(async () => finish({ id: "job-1", status: "paused" }));
    await waitFor(() => expect(screen.getByText("idle")).toBeTruthy());
  });
});
