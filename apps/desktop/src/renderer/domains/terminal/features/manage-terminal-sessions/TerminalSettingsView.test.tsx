// @vitest-environment jsdom

import { workspaceStore } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TerminalSettingsView } from "./TerminalSettingsView";

const mocked = vi.hoisted(() => ({
  closeTerminalSession: vi.fn(),
  listTerminalSessions: vi.fn(),
  showToast: vi.fn(),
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
  return mockDaemonCalls({
    "terminal.listSessions": mocked.listTerminalSessions,
    "terminal.stop": mocked.closeTerminalSession,
  });
});

vi.mock("@renderer/toast/toastStore", () => ({ showToast: mocked.showToast }));

describe("TerminalSettingsView", () => {
  beforeEach(() => {
    mocked.closeTerminalSession.mockReset();
    mocked.listTerminalSessions.mockReset();
  });

  afterEach(() => {
    cleanup();
    rendererQueryClient.clear();
    vi.clearAllMocks();
  });

  it("loads sessions and allows killing a running terminal", async () => {
    workspaceStore.setState({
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

    renderWithQueryClient(<TerminalSettingsView />);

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
  });

  it("reports a terminal that cannot be killed", async () => {
    mocked.listTerminalSessions.mockResolvedValue([
      { sessionId: "term_1", workspaceId: "workspace-1", pid: 12345, status: "running" },
    ]);
    mocked.closeTerminalSession.mockRejectedValue(new Error("denied"));
    renderWithQueryClient(<TerminalSettingsView />);

    fireEvent.click(await screen.findByRole("button", { name: "settings.terminal.actions.kill" }));

    await waitFor(() => {
      expect(mocked.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ severity: "error", title: "terminal.notice.closeFailed" }),
      );
    });
  });
});
