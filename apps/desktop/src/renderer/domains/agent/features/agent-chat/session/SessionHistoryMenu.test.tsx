import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionHistoryMenu } from "./SessionHistoryMenu";

const mocks = vi.hoisted(() => ({
  fetchSessionHistory: vi.fn(),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agent.listRecentSessions": mocks.fetchSessionHistory,
  })),
);

describe("SessionHistoryMenu", () => {
  let anchorEl: HTMLButtonElement;

  beforeEach(() => {
    anchorEl = document.createElement("button");
    document.body.appendChild(anchorEl);
    mocks.fetchSessionHistory.mockReset();
  });

  afterEach(() => {
    cleanup();
    anchorEl.remove();
  });

  it("returns the selected session summary including its original cwd", async () => {
    const session = {
      agentKind: "claude",
      sessionId: "session-1",
      timestamp: "2026-07-13T10:00:00.000Z",
      previewText: "Recover this chat",
      cwd: "/tmp/original-project",
    };
    const onSelectSession = vi.fn();
    const onClose = vi.fn();
    mocks.fetchSessionHistory.mockResolvedValue({
      sessions: [{ ...session, timestamp: Date.parse(session.timestamp) }],
    });

    renderWithQueryClient(
      <SessionHistoryMenu
        cwd="/tmp/listing-project"
        anchorEl={anchorEl}
        onClose={onClose}
        onSelectSession={onSelectSession}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Recover this chat")).toBeTruthy();
    });

    fireEvent.click(screen.getByText("Recover this chat"));

    expect(onSelectSession).toHaveBeenCalledWith({ ...session }, "Recover this chat");
    expect(onClose).toHaveBeenCalled();
    expect(mocks.fetchSessionHistory).toHaveBeenCalledWith({ cwd: "/tmp/listing-project", limit: 50 });
  });
});
