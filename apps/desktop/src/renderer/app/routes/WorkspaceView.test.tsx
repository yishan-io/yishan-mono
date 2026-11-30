// @vitest-environment jsdom

import { seedProjects } from "@renderer/domains/project/state/projectStore.testUtils";
import { workspaceSelectionStore } from "@renderer/domains/workspace";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type ReactNode, useEffect } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { projectStore } from "../../domains/project/state/projectStore";
import { sessionStore } from "../../domains/session/state/sessionStore";
import { layoutStore } from "../../domains/workbench/state/layoutStore";
import { tabStore } from "../../domains/workbench/state/tabStore";
import { overlayPanelStore } from "../workbench/overlayPanelStore";
import { WorkspaceView } from "./WorkspaceView";

const commandMocks = vi.hoisted(() => ({
  closeTabWithCleanup: vi.fn(),
  deleteSelectedFileTreeEntry: vi.fn(),
  listTerminalSessions: vi.fn(async () => []),
  loadWorkspaceSnapshot: vi.fn(async () => undefined),
  openEntryInExternalApp: vi.fn(async () => undefined),
  openTab: vi.fn(),
  refreshWorkspaceGitChanges: vi.fn(async () => undefined),
  refreshProgressingLocalTaskCount: vi.fn(async () => undefined),
  selectTab: vi.fn(),
  setActiveWorkspace: vi.fn(async () => undefined),
  setLeftPaneWidth: vi.fn(),
  activateProject: vi.fn(),
  activateWorkspace: vi.fn(),
  toggleLeftPaneVisibility: vi.fn(),
  toggleRightPaneVisibility: vi.fn(),
  undoFileTreeOperation: vi.fn(),
}));

const terminalRecoveryMocks = {
  restoreTerminalTabsFromDaemon: vi.fn(async (): Promise<string | undefined> => undefined),
  startPersistingTerminalTabs: vi.fn(() => vi.fn()),
};

const mainPaneMocks = vi.hoisted(() => ({
  unmount: vi.fn(),
}));

const rpcMocks = vi.hoisted(() => ({
  setCurrentOrg: vi.fn(async () => undefined),
}));

const eventMocks = vi.hoisted(() => ({ listener: undefined as undefined | ((payload: { action: string }) => void) }));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("../../components/SplitPaneLayout", () => ({
  SplitPaneLayout: ({ children }: { children: ReactNode }) => <div data-testid="split-pane-layout">{children}</div>,
}));

vi.mock("@renderer/rpc", () => ({
  subscribeConnectionStatus: vi.fn(() => vi.fn()),
  request: vi.fn(async () => ({})),
}));

vi.mock("../../events", () => ({
  ACTIONS: { NAVIGATE: "navigate", CLOSE_TAB: "tab.close" },
  subscribeDaemonEvent: vi.fn(() => () => undefined),
  subscribeDaemonConnectionStatus: vi.fn(() => () => undefined),
  subscribeHostEvent: vi.fn((name: string, listener: never) => {
    if (name === "app.action") eventMocks.listener = listener;
    return () => undefined;
  }),
}));

vi.mock("../../app/commands/tabCloseHandler", () => ({
  closeTabWithCleanup: commandMocks.closeTabWithCleanup,
}));

vi.mock("@renderer/domains/local-task", () => ({
  refreshProgressingLocalTaskCount: commandMocks.refreshProgressingLocalTaskCount,
  TaskHubView: () => <div data-testid="task-hub-view" />,
}));

vi.mock("@renderer/domains/git", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/git")>();
  return {
    ...actual,
    refreshWorkspaceGitChanges: commandMocks.refreshWorkspaceGitChanges,
    useAllWorkspacesGitSync: vi.fn(),
  };
});

vi.mock("@renderer/domains/workbench", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/workbench")>();
  return {
    ...actual,
    openTab: commandMocks.openTab,
    setSelectedTab: commandMocks.selectTab,
    WorkspacePaneVisibilityProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
    useWorkspacePaneVisibility: () => ({ leftCollapsed: false, onToggleLeftPane: vi.fn() }),
  };
});

vi.mock("@renderer/domains/workspace", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/workspace")>();
  return {
    ...actual,
    deleteSelectedFileTreeEntry: commandMocks.deleteSelectedFileTreeEntry,
    toggleLeftPaneVisibility: commandMocks.toggleLeftPaneVisibility,
    toggleRightPaneVisibility: commandMocks.toggleRightPaneVisibility,
    undoFileTreeOperation: commandMocks.undoFileTreeOperation,
  };
});

vi.mock("@renderer/domains/files", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/files")>();
  return {
    ...actual,
    openEntryInExternalApp: commandMocks.openEntryInExternalApp,
  };
});

vi.mock("@renderer/domains/terminal", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/domains/terminal")>();
  return {
    ...actual,
    terminalRpc: () => ({
      listSessions: commandMocks.listTerminalSessions,
      setActiveWorkspace: commandMocks.setActiveWorkspace,
    }),
  };
});

vi.mock("@renderer/domains/workspace/queries/workspaceListRefresh", () => ({
  refreshWorkspaceLists: commandMocks.loadWorkspaceSnapshot,
}));

vi.mock("@renderer/domains/overview", () => ({
  OverviewView: ({ onClose }: { onClose: () => void }) => (
    <button data-testid="overview-view" onClick={onClose} type="button" />
  ),
}));

vi.mock("@renderer/domains/scheduled-job", () => ({
  ScheduledJobView: ({ onClose }: { onClose: () => void }) => (
    <button data-testid="scheduled-job-view" onClick={onClose} type="button" />
  ),
}));

vi.mock("../../domains/workspace/ui/LeftPane/CreateProjectDialogView", () => ({
  CreateProjectDialogView: () => null,
}));

vi.mock("../features/main-workspace-shell/LeftPaneView", () => ({
  LeftPaneView: () => <div data-testid="left-pane-view" />,
}));

vi.mock("../features/main-workspace-shell/MainPaneView", () => ({
  MainPaneView: () => {
    useEffect(() => () => mainPaneMocks.unmount(), []);
    return <div data-testid="main-pane-view" />;
  },
}));

vi.mock("./OnboardingView", () => ({
  OnboardingView: () => <div data-testid="onboarding-view" />,
}));

vi.mock("../../domains/workspace/ui/WorkspaceLifecycleNoticeView", () => ({
  WorkspaceLifecycleNoticeView: () => null,
}));

vi.mock("../../domains/terminal/runtime/terminalRecovery", () => ({
  TerminalRecoveryCoordinator: vi.fn(
    class {
      restoreTerminalTabsFromDaemon = terminalRecoveryMocks.restoreTerminalTabsFromDaemon;
      startPersistingTerminalTabs = terminalRecoveryMocks.startPersistingTerminalTabs;
    },
  ),
}));

describe("WorkspaceView", () => {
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
    overlayPanelStore.getState().closeOverlayPanel();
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
        <WorkspaceView />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(commandMocks.refreshProgressingLocalTaskCount).toHaveBeenCalledTimes(1);
    });
  });

  it("loads the workspace snapshot on mount and again when selected organization changes", async () => {
    render(
      <MemoryRouter>
        <WorkspaceView />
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

  it("selects the workspace restored from daemon terminal recovery", async () => {
    terminalRecoveryMocks.restoreTerminalTabsFromDaemon.mockResolvedValueOnce("workspace-2");

    render(
      <MemoryRouter>
        <WorkspaceView />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(commandMocks.loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);
      expect(terminalRecoveryMocks.restoreTerminalTabsFromDaemon).toHaveBeenCalledTimes(1);
      expect(commandMocks.activateWorkspace).toHaveBeenCalledWith({ workspaceId: "workspace-2" });
    });
  });

  it("re-runs daemon terminal recovery when the selected organization changes", async () => {
    render(
      <MemoryRouter>
        <WorkspaceView />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(terminalRecoveryMocks.restoreTerminalTabsFromDaemon).toHaveBeenCalledTimes(1);
      expect(terminalRecoveryMocks.startPersistingTerminalTabs).toHaveBeenCalledTimes(1);
    });

    sessionStore.getState().setSessionData({
      currentUser: null,
      organizations: [{ id: "org-2", name: "Org 2" }],
      selectedOrganizationId: "org-2",
    });

    await waitFor(() => {
      expect(commandMocks.loadWorkspaceSnapshot).toHaveBeenCalledTimes(2);
      expect(terminalRecoveryMocks.restoreTerminalTabsFromDaemon).toHaveBeenCalledTimes(2);
      expect(terminalRecoveryMocks.startPersistingTerminalTabs).toHaveBeenCalledTimes(2);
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
      overlayPanelStore.getState().setOverlayPanel(overlayPanel);

      render(
        <MemoryRouter>
          <WorkspaceView />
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
        <WorkspaceView />
      </MemoryRouter>,
    );

    for (const overlayPanel of ["overview", "scheduledJob", "tasks"] as const) {
      act(() => overlayPanelStore.getState().setOverlayPanel(overlayPanel));
      expect(mainPaneMocks.unmount).not.toHaveBeenCalled();
    }
  });

  it("returns from the overview overlay to the workspace pane on organization switch", async () => {
    setWorkspaceProjectsLoaded();
    overlayPanelStore.getState().setOverlayPanel("overview");

    render(
      <MemoryRouter>
        <WorkspaceView />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("main-pane-view")).toBeTruthy();
    expect(screen.getByTestId("overview-view")).toBeTruthy();

    await waitFor(() => {
      expect(commandMocks.loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      sessionStore.getState().setSelectedOrganizationId("org-2");
    });

    await waitFor(() => {
      expect(screen.getByTestId("main-pane-view")).toBeTruthy();
      expect(screen.queryByTestId("overview-view")).toBeNull();
      expect(commandMocks.loadWorkspaceSnapshot).toHaveBeenCalledTimes(2);
    });
  });

  it("returns from the scheduled job overlay to the workspace pane on organization switch", async () => {
    setWorkspaceProjectsLoaded();
    overlayPanelStore.getState().setOverlayPanel("scheduledJob");

    render(
      <MemoryRouter>
        <WorkspaceView />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("main-pane-view")).toBeTruthy();
    expect(screen.getByTestId("scheduled-job-view")).toBeTruthy();

    await waitFor(() => {
      expect(commandMocks.loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      sessionStore.getState().setSelectedOrganizationId("org-2");
    });

    await waitFor(() => {
      expect(screen.getByTestId("main-pane-view")).toBeTruthy();
      expect(screen.queryByTestId("scheduled-job-view")).toBeNull();
      expect(commandMocks.loadWorkspaceSnapshot).toHaveBeenCalledTimes(2);
    });
  });

  it("returns from the tasks overlay to the workspace pane on organization switch", async () => {
    setWorkspaceProjectsLoaded();
    overlayPanelStore.getState().setOverlayPanel("tasks");

    render(
      <MemoryRouter>
        <WorkspaceView />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("main-pane-view")).toBeTruthy();
    expect(screen.getByTestId("task-hub-view")).toBeTruthy();

    await waitFor(() => {
      expect(commandMocks.loadWorkspaceSnapshot).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      sessionStore.getState().setSelectedOrganizationId("org-2");
    });

    await waitFor(() => {
      expect(screen.getByTestId("main-pane-view")).toBeTruthy();
      expect(screen.queryByTestId("task-hub-view")).toBeNull();
      expect(commandMocks.loadWorkspaceSnapshot).toHaveBeenCalledTimes(2);
    });
  });

  it.each([
    ["overview", "overview-view"],
    ["scheduledJob", "scheduled-job-view"],
  ] as const)("closes the %s overlay", (overlayPanel, overlayView) => {
    setWorkspaceProjectsLoaded();
    overlayPanelStore.getState().setOverlayPanel(overlayPanel);

    render(
      <MemoryRouter>
        <WorkspaceView />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId(overlayView));

    expect(screen.getByTestId("main-pane-view")).toBeTruthy();
    expect(screen.queryByTestId(overlayView)).toBeNull();
  });

  it("routes the close-tab app action through the App cleanup command", async () => {
    tabStore.setState({ selectedTabId: "tab-1" });
    render(
      <MemoryRouter>
        <WorkspaceView />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(eventMocks.listener).toBeTypeOf("function");
    });
    eventMocks.listener?.({ action: "tab.close" });

    expect(commandMocks.closeTabWithCleanup).toHaveBeenCalledWith("tab-1");
  });

  it("renders nothing while projects have not yet loaded", () => {
    // isProjectsLoaded starts false — snapshot not yet fetched
    const { container } = render(
      <MemoryRouter>
        <WorkspaceView />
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
        <WorkspaceView />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("onboarding-view")).toBeTruthy();
    expect(screen.queryByTestId("split-pane-layout")).toBeNull();
  });
});
