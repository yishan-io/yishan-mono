import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { RecentAgentSessions } from "./RecentAgentSessions";

const mocks = vi.hoisted(() => ({
  fetchSessionHistory: vi.fn(),
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agentSession.listSessions": mocks.fetchSessionHistory,
  })),
);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      (
        ({
          "launch.recent.title": "Recent agent sessions",
          "launch.recent.defaultTitle": "Agent Chat",
          "common.time.now": "now",
        }) as Record<string, string>
      )[key] ?? key,
  }),
}));

const initialAgentSessionState = agentSessionStore.getState();

afterEach(() => {
  agentSessionStore.setState(initialAgentSessionState, true);
});

describe("RecentAgentSessions", () => {
  it("opens the selected session as an agent chat in the session store", async () => {
    mocks.fetchSessionHistory.mockResolvedValueOnce({
      sessions: [
        {
          sessionId: "history-1",
          timestamp: Date.now(),
          previewText: "Review the implementation",
          cwd: "/tmp/project",
        },
      ],
    });

    renderWithQueryClient(<RecentAgentSessions workspaceId="workspace-1" cwd="/tmp/project" />);

    fireEvent.click(await screen.findByRole("button", { name: /Review the implementation/ }));

    expect(agentSessionStore.getState().sessions["history-1"]).toMatchObject({
      id: "history-1",
      workspaceId: "workspace-1",
      title: "Review the implementation",
      cwd: "/tmp/project",
      view: "full",
      status: "live",
      shouldSelect: true,
    });
    // A history session resumes; it is not a fresh chat.
    expect(agentSessionStore.getState().sessions["history-1"]?.fresh).toBeUndefined();
  });
});
