// @vitest-environment jsdom

import { workspaceStore } from "@renderer/domains/workspace";
import { seedWorkspaces } from "@renderer/domains/workspace/queries/workspaceData.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { renderWithQueryClient } from "@renderer/testing/renderWithQueryClient";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { terminalSessionStore } from "../../state/terminalSessionStore";
import { TerminalTabPorts } from "./TerminalTabPorts";

const mocked = vi.hoisted(() => ({
  activateWorkspace: vi.fn(),
  killTerminalProcess: vi.fn(),
  listDetectedPorts: vi.fn(),
}));

vi.mock("@renderer/domains/preferences", () => ({ usePreference: () => ({ isEnabled: true }) }));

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
    "terminal.killProcess": mocked.killTerminalProcess,
    "terminal.listDetectedPorts": mocked.listDetectedPorts,
  });
});

let navigateToSettings: (() => void) | null = null;

/** Renders the same workspace shell across child routes so settings behaves like an overlay. */
function WorkspaceShell() {
  const navigate = useNavigate();
  navigateToSettings = () => {
    navigate("/settings");
  };

  return (
    <>
      <TerminalTabPorts tabId="terminal-tab-1" />
      <Outlet />
    </>
  );
}

/** Mounts the workspace shell with index and settings routes used for menu-close regression coverage. */
function renderWorkspaceShell() {
  return renderWithQueryClient(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<WorkspaceShell />}>
          <Route index element={null} />
          <Route path="settings" element={<div data-testid="settings-overlay">settings-overlay</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
    rendererQueryClient,
  );
}

const initialSessionState = terminalSessionStore.getState();

describe("TerminalTabPorts", () => {
  beforeEach(() => {
    mocked.listDetectedPorts.mockReset();
    mocked.killTerminalProcess.mockReset();

    mocked.listDetectedPorts.mockResolvedValue([
      {
        sessionId: "terminal-session-1",
        workspaceId: "workspace-1",
        port: 3000,
        pid: 6510,
        processName: "node",
        address: "0.0.0.0",
      },
      {
        sessionId: "terminal-session-1",
        workspaceId: "workspace-1",
        port: 3001,
        pid: 6511,
        processName: "node",
        address: "0.0.0.0",
      },
      {
        sessionId: "terminal-session-2",
        workspaceId: "workspace-1",
        port: 8080,
        pid: 7000,
        processName: "go",
        address: "0.0.0.0",
      },
    ]);

    workspaceStore.setState({
      activeProjectId: "repo-1",
      activeWorkspaceId: "workspace-1",
    });
    seedWorkspaces([
      {
        id: "workspace-1",
        projectId: "repo-1",
        name: "Workspace 1",
        sourceBranch: "main",
        branch: "main",
        localPath: "/tmp/repo-1/workspace-1",
      },
    ]);

    terminalSessionStore.setState(initialSessionState, true);
    terminalSessionStore.getState().add({
      id: "terminal-tab-1",
      workspaceId: "workspace-1",
      title: "Terminal",
      paneId: "pane-1",
      daemonSessionId: "terminal-session-1",
    });
  });

  afterEach(() => {
    cleanup();
    rendererQueryClient.clear();
    navigateToSettings = null;
    terminalSessionStore.setState(initialSessionState, true);
    vi.clearAllMocks();
  });

  it("closes the ports dropdown when the settings route opens", async () => {
    renderWorkspaceShell();

    fireEvent.click(await screen.findByRole("button", { name: "terminal.ports.toggleLabel" }));
    expect(await screen.findByText("3000")).toBeTruthy();

    if (!navigateToSettings) {
      throw new Error("Expected settings navigation helper to be initialized.");
    }
    navigateToSettings();

    await waitFor(() => {
      expect(screen.getByTestId("settings-overlay")).toBeTruthy();
      expect(screen.queryByText("3000")).toBeNull();
    });
  });

  it("kills pid when close port action is clicked", async () => {
    mocked.killTerminalProcess.mockResolvedValue({ killed: true });
    renderWorkspaceShell();

    fireEvent.click(await screen.findByRole("button", { name: "terminal.ports.toggleLabel" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "terminal.ports.close" }))[0] as HTMLElement);

    await waitFor(() => {
      expect(mocked.killTerminalProcess).toHaveBeenCalledWith({ pid: 6510 });
      expect(mocked.listDetectedPorts).toHaveBeenCalledTimes(2);
    });
  });

  it("shows the first port of its own terminal and how many more", async () => {
    renderWorkspaceShell();

    const toggle = await screen.findByRole("button", { name: "terminal.ports.toggleLabel" });
    expect(toggle.textContent).toBe(":3000 +1");
    fireEvent.click(toggle);
    expect(await screen.findByText("3001")).toBeTruthy();
    expect(screen.queryByText("8080")).toBeNull();
  });
});
