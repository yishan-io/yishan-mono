import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { mockDaemonCalls } from "@renderer/transport/daemon/daemonCallMock.testUtils";

// @vitest-environment jsdom

import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { agentSessionStore } from "../../../state/agentSessionStore";
import { RecentAgentSessions } from "./RecentAgentSessions";

const mocks = vi.hoisted(() => ({
  fetchRecentSessions: vi.fn(),
  openTerminal: vi.fn(),
}));

vi.mock("@renderer/domains/terminal", () => ({
  terminalSessionStore: { getState: () => ({ open: mocks.openTerminal }) },
}));

vi.mock("@renderer/transport/daemon", () =>
  mockDaemonCalls(() => ({
    "agent.listRecentSessions": mocks.fetchRecentSessions,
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
    mocks.fetchRecentSessions.mockResolvedValueOnce({
      sessions: [
        {
          agentKind: "ys",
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

  it("resumes a Claude Code session in a terminal", async () => {
    mocks.fetchRecentSessions.mockResolvedValueOnce({
      sessions: [
        {
          agentKind: "claude",
          sessionId: "claude-1",
          timestamp: Date.now(),
          name: "Fix the build",
          cwd: "/tmp/project",
        },
      ],
    });
    renderWithQueryClient(<RecentAgentSessions workspaceId="workspace-1" cwd="/tmp/project" />);
    fireEvent.click(await screen.findByRole("button", { name: /Fix the build/ }));

    expect(mocks.openTerminal).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      title: "Fix the build",
      launchCommand: "claude --resume claude-1",
      agentKind: "claude",
    });
  });
});
