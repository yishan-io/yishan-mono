// @vitest-environment jsdom

import { sessionStore } from "@renderer/domains/session/state/sessionStore";
import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { projectStore } from "@renderer/domains/workspace/state/projectStore";
import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type ReactNode, useEffect } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { layoutStore } from "../../state/layoutStore";
import { tabStore } from "../../tabs/state/tabStore";
import { WorkspaceShell } from "./WorkspaceShell";

const commandMocks = vi.hoisted(() => ({
  listTerminalSessions: vi.fn(async () => []),
  loadWorkspaceSnapshot: vi.fn(async () => undefined),
  refreshProgressingLocalTaskCount: vi.fn(async () => undefined),
  setActiveWorkspace: vi.fn(async () => undefined),
  activateProject: vi.fn(),
  activateWorkspace: vi.fn(),
}));

const terminalRecoveryMocks = vi.hoisted(() => ({
  restoreTerminalSessionsFromDaemon: vi.fn(async (list: () => Promise<unknown[]>) => {
    await list();
  }),
}));

const mainPaneMocks = vi.hoisted(() => ({
  unmount: vi.fn(),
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
  return {
    daemonClient: {
      ...mockDaemonCalls({
        "terminal.listSessions": commandMocks.listTerminalSessions,
        "workspace.setActive": commandMocks.setActiveWorkspace,
      }).daemonClient,
    },
  };
});

vi.mock("@renderer/transport/daemon/events", () => ({
  subscribeDaemonEvent: vi.fn(() => () => undefined),
}));

vi.mock("@renderer/domains/local-task", () => ({
  refreshProgressingLocalTaskCount: commandMocks.refreshProgressingLocalTaskCount,
  TaskHubView: () => <div data-testid="task-hub-view" />,
}));

vi.mock("@renderer/domains/git", () => ({
  useAllWorkspacesGitSync: vi.fn(),
  useSelectedWorkspaceGitSync: vi.fn(),
}));

vi.mock("./useSidePaneState", () => ({
  useSidePaneState: () => ({ leftCollapsed: false, onToggleLeftPane: vi.fn() }),
}));

vi.mock("@renderer/domains/workspace/queries/workspaceListRefresh", () => ({
  refreshWorkspaceLists: commandMocks.loadWorkspaceSnapshot,
}));

vi.mock("@renderer/domains/overview", () => ({
  OverviewView: ({ onClose }: { onClose: () => void }) => (
    <button data-testid="overview-view" onClick={onClose} type="button" />
  ),
}));

vi.mock("@renderer/domains/scheduled-job", () => ({
  ScheduledJobView: () => <div data-testid="scheduled-job-view" />,
}));

vi.mock("./left-pane/LeftPane", () => ({
  LeftPane: () => <div data-testid="left-pane-view" />,
}));

vi.mock("./main-pane/MainPane", () => ({
  MainPane: () => {
    useEffect(() => () => mainPaneMocks.unmount(), []);
    return <div data-testid="main-pane-view" />;
  },
}));

vi.mock("../onboarding/OnboardingView", () => ({
  OnboardingView: () => <div data-testid="onboarding-view" />,
}));

vi.mock("@renderer/domains/terminal/runtime/terminalRecovery", () => ({
  restoreTerminalSessionsFromDaemon: terminalRecoveryMocks.restoreTerminalSessionsFromDaemon,
}));

describe("WorkspaceShell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    class ResizeObserverMock {
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", ResizeObserverMock);

    layoutStore.setState({ leftWidth: 280 });
    sessionStore.setState({
      authStatusResolved: true,
      currentUser: null,
      isAuthenticated: true,
      loaded: true,
      organizations: [
        { id: "org-1", name: "Org 1" },
        { id: "org-2", name: "Org 2" },
      ],
      selectedOrganizationId: "org-1",
    });
    tabStore.setState({ tabs: [], selectedTabId: "" });
    seedWorkspaces([]);
    seedProjects([], { loaded: false });
    layoutStore.getState().setOverlayPanel(null);
    workspaceSelectionStore.setState({
      activateProject: commandMocks.activateProject,
      activateWorkspace: commandMocks.activateWorkspace,
    });
    workspaceSelectionStore.getState().setActiveWorkspaceId("");
  });

  afterEach(() => {
    cleanup();
    commandMocks.loadWorkspaceSnapshot.mockImplementation(async () => undefined);
    vi.unstubAllGlobals();
  });

  function setWorkspaceProjectsLoaded() {
    const load = async () => {
      seedProjects([{ id: "project-1", name: "Project 1" }], { loaded: true });
      return undefined;
    };
    void load();
    // A snapshot load, as for an organization switch, loads that scope's projects.
    commandMocks.loadWorkspaceSnapshot.mockImplementation(load);
  }

  it("refreshes the progressing-task count once on mount", async () => {
    setWorkspaceProjectsLoaded();
    workspaceSelectionStore.getState().setActiveWorkspaceId("workspace-1");

    render(
      <MemoryRouter>
        <WorkspaceShell />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(commandMocks.refreshProgressingLocalTaskCount).toHaveBeenCalledTimes(1);
    });
  });

  it("loads the workspace snapshot on mount and again when selected organization changes", async () => {
    render(
      <MemoryRouter>
        <WorkspaceShell />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(commandMocks.loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);
    });

    sessionStore.getState().setSessionData({
      currentUser: null,
      organizations: [{ id: "org-2", name: "Org 2" }],
      selectedOrganizationId: "org-2",
    });

    await waitFor(() => {
      expect(commandMocks.loadWorkspaceSnapshot).toHaveBeenCalledTimes(2);
    });
  });

  it("restores the running daemon terminal sessions on mount", async () => {
    render(
      <MemoryRouter>
        <WorkspaceShell />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(terminalRecoveryMocks.restoreTerminalSessionsFromDaemon).toHaveBeenCalledTimes(1);
      expect(commandMocks.listTerminalSessions).toHaveBeenCalledWith({ includeExited: false });
    });
  });

  it("re-runs daemon terminal recovery when the selected organization changes", async () => {
    render(
      <MemoryRouter>
        <WorkspaceShell />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(terminalRecoveryMocks.restoreTerminalSessionsFromDaemon).toHaveBeenCalledTimes(1);
    });

    sessionStore.getState().setSessionData({
      currentUser: null,
      organizations: [{ id: "org-2", name: "Org 2" }],
      selectedOrganizationId: "org-2",
    });

    await waitFor(() => {
      expect(commandMocks.loadWorkspaceSnapshot).toHaveBeenCalledTimes(2);
      expect(terminalRecoveryMocks.restoreTerminalSessionsFromDaemon).toHaveBeenCalledTimes(2);
    });
  });

  it.each([
    ["overview", "overview-view", "scheduled-job-view", "task-hub-view"],
    ["scheduledJob", "scheduled-job-view", "overview-view", "task-hub-view"],
    ["tasks", "task-hub-view", "overview-view", "scheduled-job-view"],
  ] as const)(
    "keeps MainPane mounted beneath only the selected %s overlay",
    (overlayPanel, selectedView, ...hiddenViews) => {
      setWorkspaceProjectsLoaded();
      layoutStore.getState().setOverlayPanel(overlayPanel);

      render(
        <MemoryRouter>
          <WorkspaceShell />
        </MemoryRouter>,
      );

      expect(screen.getByTestId("main-pane-view")).toBeTruthy();
      expect(screen.getByTestId(selectedView)).toBeTruthy();
      for (const hiddenView of hiddenViews) {
        expect(screen.queryByTestId(hiddenView)).toBeNull();
      }
    },
  );

  it("does not unmount MainPane while changing overlays", () => {
    setWorkspaceProjectsLoaded();

    render(
      <MemoryRouter>
        <WorkspaceShell />
      </MemoryRouter>,
    );

    for (const overlayPanel of ["overview", "scheduledJob", "tasks"] as const) {
      act(() => layoutStore.getState().setOverlayPanel(overlayPanel));
      expect(mainPaneMocks.unmount).not.toHaveBeenCalled();
    }
  });

  it("closes the overview overlay", () => {
    setWorkspaceProjectsLoaded();
    layoutStore.getState().setOverlayPanel("overview");

    render(
      <MemoryRouter>
        <WorkspaceShell />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId("overview-view"));

    expect(screen.getByTestId("main-pane-view")).toBeTruthy();
    expect(screen.queryByTestId("overview-view")).toBeNull();
  });

  it("renders nothing while projects have not yet loaded", () => {
    // isProjectsLoaded starts false — snapshot not yet fetched
    const { container } = render(
      <MemoryRouter>
        <WorkspaceShell />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId("onboarding-view")).toBeNull();
    expect(screen.queryByTestId("split-pane-layout")).toBeNull();
    expect(container.firstChild).toBeNull();
  });

  it("renders onboarding view when projects are loaded but empty", () => {
    seedProjects([], { loaded: true });
    seedProjects([]);

    render(
      <MemoryRouter>
        <WorkspaceShell />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("onboarding-view")).toBeTruthy();
    expect(screen.queryByTestId("split-pane-layout")).toBeNull();
  });
});
