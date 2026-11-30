// @vitest-environment jsdom

import { terminalSessionStore } from "@renderer/domains/terminal";
import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tabStore } from "../../../domains/workbench/state/tabStore";
import { WorkspacePortsMenuControl } from "./WorkspacePortsMenuControl";

const mocked = vi.hoisted(() => ({
  activateWorkspace: vi.fn(),
  killTerminalProcess: vi.fn(),
  listDetectedPorts: vi.fn(),
  setSelectedWorkspaceId: vi.fn(),
  selectTab: vi.fn(),
  subscribeDetectedPorts: vi.fn(() => () => {}),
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

vi.mock("@renderer/domains/terminal", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/terminal")>();
  return {
    ...actual,
    terminalRpc: () => ({ killProcess: mocked.killTerminalProcess, listDetectedPorts: mocked.listDetectedPorts }),
  };
});

// Port changes arrive as a daemon event; route them to the test's port subscription.
vi.mock("@renderer/events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/events")>()),
  subscribeDaemonEvent: (topic: string, listener: (payload: { ports: unknown[] }) => void) =>
    topic === "terminal.detectedPorts.changed"
      ? (mocked.subscribeDetectedPorts as (onPorts: (ports: unknown[]) => void) => () => void)((ports) =>
          listener({ ports }),
        )
      : () => undefined,
}));

vi.mock("@renderer/domains/workbench", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/workbench")>();
  return {
    ...actual,
    activateWorkspace: mocked.activateWorkspace,
  };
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
      <WorkspacePortsMenuControl />
      <Outlet />
    </>
  );
}

/** Mounts the workspace shell with index and settings routes used for menu-close regression coverage. */
function renderWorkspaceShell() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<WorkspaceShell />}>
          <Route index element={null} />
          <Route path="settings" element={<div data-testid="settings-overlay">settings-overlay</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const initialTabState = tabStore.getState();
const initialSessionState = terminalSessionStore.getState();

describe("WorkspacePortsMenuControl", () => {
  beforeEach(() => {
    mocked.listDetectedPorts.mockReset();
    mocked.killTerminalProcess.mockReset();
    mocked.setSelectedWorkspaceId.mockReset();
    mocked.selectTab.mockReset();

    mocked.listDetectedPorts.mockResolvedValue([
      {
        sessionId: "terminal-session-1",
        workspaceId: "workspace-1",
        port: 3000,
        pid: 6510,
        processName: "node",
        address: "0.0.0.0",
      },
    ]);

    workspaceSelectionStore.setState({
      activeProjectId: "repo-1",
      activeWorkspaceId: "workspace-1",
    });
    seedWorkspaces([
      {
        id: "workspace-1",
        repoId: "repo-1",
        name: "Workspace 1",
        title: "Workspace 1",
        sourceBranch: "main",
        branch: "main",
        summaryId: "workspace-1",
        worktreePath: "/tmp/repo-1/workspace-1",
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
    tabStore.setState({
      tabs: [
        {
          id: "terminal-tab-1",
          workspaceId: "workspace-1",
          title: "Terminal",
          pinned: false,
          kind: "terminal",
          data: { title: "Terminal" },
        },
      ],
      selectedTabId: "terminal-tab-1",
      selectedTabIdByWorkspaceId: {
        "workspace-1": "terminal-tab-1",
      },
    });
  });

  afterEach(() => {
    cleanup();
    navigateToSettings = null;
    tabStore.setState(initialTabState, true);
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
    mocked.killTerminalProcess.mockResolvedValue({ ok: true });
    renderWorkspaceShell();

    fireEvent.click(await screen.findByRole("button", { name: "terminal.ports.toggleLabel" }));
    fireEvent.click(await screen.findByRole("button", { name: "Close port 3000" }));

    await waitFor(() => {
      expect(mocked.killTerminalProcess).toHaveBeenCalledWith({ pid: 6510 });
    });
  });
});
