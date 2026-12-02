// @vitest-environment jsdom

import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { terminalSessionStore } from "../../state/terminalSessionStore";
import { TerminalSettingsView } from "./TerminalSettingsView";

const mocked = vi.hoisted(() => ({
  closeTerminalSession: vi.fn(),
  listTerminalSessions: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("@renderer/transport/daemon", async () => {
  const { mockDaemonCalls } = await import("@renderer/transport/daemon/daemonCallMock.testUtils");
  return mockDaemonCalls({ "terminal.listSessions": mocked.listTerminalSessions });
});

vi.mock("../../daemon/daemonTerminalClient", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../daemon/daemonTerminalClient")>();
  return {
    ...actual,
    closeDaemonTerminalSession: mocked.closeTerminalSession,
  };
});

const initialSessionState = terminalSessionStore.getState();

describe("TerminalSettingsView", () => {
  beforeEach(() => {
    mocked.closeTerminalSession.mockReset();
    mocked.listTerminalSessions.mockReset();
    terminalSessionStore.setState(initialSessionState, true);
  });

  afterEach(() => {
    cleanup();
    terminalSessionStore.setState(initialSessionState, true);
    vi.clearAllMocks();
  });

  it("loads sessions and allows killing a running terminal", async () => {
    terminalSessionStore
      .getState()
      .add({ id: "terminal-tab-1", workspaceId: "workspace-1", title: "Terminal", daemonSessionId: "term_1" });
    workspaceSelectionStore.setState({
      activeWorkspaceId: "workspace-1",
    });
    mocked.listTerminalSessions.mockResolvedValue([
      {
        sessionId: "term_1",
        workspaceId: "workspace-1",
        cwd: "/tmp/repo",
        pid: 12345,
        cols: 120,
        rows: 36,
        status: "running",
        exitCode: null,
        signalCode: null,
      },
    ]);
    mocked.closeTerminalSession.mockResolvedValue(undefined);

    render(<TerminalSettingsView />);

    await waitFor(() => {
      expect(screen.getByText("term_1")).toBeTruthy();
    });
    expect(screen.getByText("settings.terminal.unknownWorkspace")).toBeTruthy();
    expect(screen.getAllByText("settings.terminal.unknownRepo").length).toBeGreaterThan(0);
    expect(screen.getByText("12345")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "settings.terminal.actions.kill" }));

    await waitFor(() => {
      expect(mocked.closeTerminalSession).toHaveBeenCalledWith({ sessionId: "term_1" });
    });
    await waitFor(() => {
      expect(screen.queryByText("term_1")).toBeNull();
      expect(screen.getByText("settings.terminal.empty")).toBeTruthy();
    });
    expect(terminalSessionStore.getState().sessions["terminal-tab-1"]).toBeUndefined();
  });
});
