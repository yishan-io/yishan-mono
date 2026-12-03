// @vitest-environment jsdom

import { WorkspaceGitInfo } from "@renderer/domains/git/features/workspace-git-info/WorkspaceGitInfo";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@shared/contracts/generated/daemon";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, vi } from "vitest";
import { NavigatorView } from "./NavigatorView";

type MockWorkspace = {
  id: string;
  name?: string;
  sourceBranch?: string;
  branch?: string;
  localPath?: string;
  projectId?: string;
  nodeId?: string;
  kind?: "worktree" | "primary" | "folder";
  status?: "active" | "closed" | "provisioning";
};

const mocked = vi.hoisted(() => {
  const closeWorkspace = vi.fn();
  const deleteProject = vi.fn();
  const activateProject = vi.fn();
  const activateWorkspace = vi.fn();
  const setLastUsedExternalAppId = vi.fn();
  const openEntryInExternalApp = vi.fn();
  const listDetectedExternalAppIds = vi.fn();
  const reorderWorkspace = vi.fn();
  const moveProject = vi.fn();
  let rendererPlatform = "darwin";

  const stateRef: {
    current: {
      projects: Array<{
        id: string;
        name: string;
        workspaces: MockWorkspace[];
        icon: string;
        color: string;
      }>;
      workspaces: MockWorkspace[];
      selectedProjectId: string;
      selectedWorkspaceId: string;
      displayProjectIds: string[];
      lastUsedExternalAppId?: string;
      pullRequestByWorkspaceId: Record<string, unknown>;
      currentBranchByWorkspaceId: Record<string, string>;
      setWorkspaceCurrentBranch: (workspaceId: string, branch: string) => void;
      changeTotalsByWorkspaceId: Record<string, { additions: number; deletions: number }>;
      setLastUsedExternalAppId: (appId: string) => void;
      agentStatusByWorkspaceId: Record<string, "running" | "waiting_input">;
      unreadToneByWorkspaceId: Record<string, "success" | "error">;
      progressByWorkspaceId: Record<string, { isComplete: boolean }>;
    };
  } = {
    current: {
      projects: [],
      workspaces: [],
      selectedProjectId: "",
      selectedWorkspaceId: "",
      displayProjectIds: [],
      lastUsedExternalAppId: undefined,
      pullRequestByWorkspaceId: {},
      currentBranchByWorkspaceId: {},
      setWorkspaceCurrentBranch: (workspaceId: string, branch: string) => {
        stateRef.current.currentBranchByWorkspaceId = {
          ...stateRef.current.currentBranchByWorkspaceId,
          [workspaceId]: branch,
        };
      },
      changeTotalsByWorkspaceId: {},
      setLastUsedExternalAppId,
      agentStatusByWorkspaceId: {},
      unreadToneByWorkspaceId: {},
      progressByWorkspaceId: {},
    },
  };

  const workspaceStore = Object.assign(
    vi.fn((selector: (state: typeof stateRef.current) => unknown) => selector(stateRef.current)),
    { getState: () => stateRef.current },
  );

  return {
    closeWorkspace,
    deleteProject,
    activateProject,
    activateWorkspace,
    setLastUsedExternalAppId,
    openEntryInExternalApp,
    listDetectedExternalAppIds,
    setWorkspaceCurrentBranch: vi.fn((workspaceId: string, branch: string) => {
      stateRef.current.currentBranchByWorkspaceId = {
        ...stateRef.current.currentBranchByWorkspaceId,
        [workspaceId]: branch,
      };
    }),
    get rendererPlatform() {
      return rendererPlatform;
    },
    set rendererPlatform(value: string) {
      rendererPlatform = value;
    },
    stateRef,
    reorderWorkspace,
    moveProject,
    workspaceStore,
  };
});

// The imported terminal runtime subscribes at module load. Do not start a
// real socket/reconnect loop while hover tests drain fake timers.
vi.mock("@renderer/transport/host/bridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/transport/host/bridge")>()),
  getDesktopHostBridge: () => ({
    apps: {
      openEntry: (...args: unknown[]) => mocked.openEntryInExternalApp(...args),
      list: (...args: unknown[]) => mocked.listDetectedExternalAppIds(...args),
    },
  }),
}));

vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: {
    subscribeConnectionStatus: vi.fn(() => () => {}),
    call: vi.fn(async (method: string) => {
      throw new Error(`Unexpected daemon RPC: ${method}`);
    }),
  },
}));

vi.mock("react-i18next", () => ({
  initReactI18next: {
    type: "3rdParty",
    init: () => undefined,
  },
  useTranslation: () => ({
    t: (key: string, params?: { app?: string }) =>
      key === "workspace.actions.openInExternalAppQuick"
        ? `workspace.actions.openInExternalAppQuick:${params?.app}`
        : key === "layout.toggleWithShortcut"
          ? `${(params as { label?: string; shortcut?: string } | undefined)?.label ?? ""} (${(params as { label?: string; shortcut?: string } | undefined)?.shortcut ?? ""})`
          : key,
  }),
}));

vi.mock("../../../../shortcuts/shortcutDisplay", () => ({
  getShortcutDisplayLabelById: (shortcutId: string) => {
    if (shortcutId === "create-workspace") {
      return "⌘+N";
    }

    return null;
  },
}));

vi.mock("../create-workspace/CreateWorkspaceDialogView", () => ({
  CreateWorkspaceDialogView: () => <div data-testid="create-workspace-dialog" />,
}));

vi.mock("../rename-workspace/RenameWorkspaceDialogView", () => ({
  RenameWorkspaceDialogView: () => <div data-testid="rename-workspace-dialog" />,
}));

vi.mock("../../commands/closeWorkspace", () => ({
  closeWorkspace: mocked.closeWorkspace,
}));

vi.mock("../../commands/deleteProject", () => ({ deleteProject: mocked.deleteProject }));
vi.mock("../../commands/updateProjectConfig", () => ({ updateProjectConfig: vi.fn() }));

vi.mock("@renderer/ui/project/projectIcons", () => ({
  renderProjectIcon: () => "R",
}));
vi.mock("../../state/projectLookups", async () =>
  (await import("../../state/projectLookups.testUtils")).createProjectLookupsMock(
    () => mocked.stateRef.current.projects as unknown as ProjectWithWorkspaces[],
    () => mocked.stateRef.current.displayProjectIds,
    () => mocked.stateRef.current.lastUsedExternalAppId as string | undefined,
  ),
);

vi.mock("../../state/workspaceLookups", async () =>
  (await import("../../state/workspaceLookups.testUtils")).createWorkspaceLookupsMock(
    () => mocked.stateRef.current.workspaces as unknown as WorkspaceRecord[],
  ),
);

vi.mock("../../commands/workspaceCommands", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../commands/workspaceCommands")>()),
  reorderWorkspace: mocked.reorderWorkspace,
}));

vi.mock("../../commands/projectOrderCommands", () => ({ moveProject: mocked.moveProject }));

vi.mock("../project-config/ProjectConfigDialogView", () => ({
  ProjectConfigDialogView: () => <div data-testid="repo-config-dialog" />,
}));

vi.mock("../../daemon/projectListPreferences", () => ({
  getProjectListPreferences: async () => ({ version: 1, by_project: { foldedProjectIds: [] } }),
  setProjectListPreferences: async () => undefined,
}));

vi.mock("@renderer/domains/workspace/state/workspaceSelectionStore", () => {
  const navState = () => ({
    activeProjectId: mocked.stateRef.current.selectedProjectId ?? "",
    activeWorkspaceId: mocked.stateRef.current.selectedWorkspaceId ?? "",
    overlayPanel: null,
  });
  const navStore = Object.assign(
    vi.fn((selector: (state: Record<string, unknown>) => unknown) => {
      return selector(navState());
    }),
    {
      getState: navState,
      subscribe: vi.fn(() => () => {}),
      setState: vi.fn((partial: Record<string, unknown>) => {
        Object.assign(mocked.stateRef.current, partial);
      }),
    },
  );
  const baseGetState = (navStore as unknown as { getState: () => object }).getState;
  Object.assign(navStore, {
    getState: () => ({
      ...baseGetState(),
      activateProject: mocked.activateProject,
      activateWorkspace: mocked.activateWorkspace,
    }),
  });
  return { workspaceSelectionStore: navStore };
});

vi.mock("../../../git/state/gitProjectionStore", () => {
  const project = (
    selector: (state: {
      pullRequestByWorkspaceId: Record<string, unknown>;
      currentBranchByWorkspaceId: Record<string, string>;
      changeTotalsByWorkspaceId: Record<string, { additions: number; deletions: number }>;
      setWorkspaceCurrentBranch: (id: string, branch: string) => void;
    }) => unknown,
  ) =>
    selector({
      pullRequestByWorkspaceId: mocked.stateRef.current.pullRequestByWorkspaceId,
      currentBranchByWorkspaceId: mocked.stateRef.current.currentBranchByWorkspaceId,
      changeTotalsByWorkspaceId: mocked.stateRef.current.changeTotalsByWorkspaceId,
      setWorkspaceCurrentBranch: mocked.stateRef.current.setWorkspaceCurrentBranch,
    });
  (project as unknown as { getState: () => typeof mocked.stateRef.current }).getState = () => mocked.stateRef.current;
  return { gitProjectionStore: project };
});

vi.mock("../../state/projectStore", () => {
  const projectStore = (
    selector: (state: { projects: unknown[]; displayProjectIds: string[]; lastUsedExternalAppId?: string }) => unknown,
  ) =>
    selector({
      projects: mocked.stateRef.current.projects ?? [],
      displayProjectIds: mocked.stateRef.current.displayProjectIds ?? [],
      lastUsedExternalAppId: mocked.stateRef.current.lastUsedExternalAppId as string | undefined,
    });
  (
    projectStore as unknown as {
      getState: () => { projects: unknown[]; displayProjectIds: string[]; lastUsedExternalAppId?: string };
    }
  ).getState = () => ({
    projects: mocked.stateRef.current.projects ?? [],
    displayProjectIds: mocked.stateRef.current.displayProjectIds ?? [],
    lastUsedExternalAppId: mocked.stateRef.current.lastUsedExternalAppId as string | undefined,
    setLastUsedExternalAppId: mocked.setLastUsedExternalAppId,
  });
  return { projectStore };
});

vi.mock("../../../session/state/sessionStore", () => ({
  sessionStore: Object.assign(
    vi.fn((selector: (state: { selectedOrganizationId: string }) => unknown) =>
      selector({ selectedOrganizationId: "org-1" }),
    ),
    { getState: () => ({ selectedOrganizationId: "org-1" }) },
  ),
}));

vi.mock("../../state/workspaceStatusStore", () => ({
  workspaceStatusStore: mocked.workspaceStore,
}));

vi.mock("../../state/workspaceCreateProgressStore", () => ({
  workspaceCreateProgressStore: vi.fn(
    (selector: (state: { progressByWorkspaceId: Record<string, { isComplete: boolean }> }) => unknown) =>
      selector({ progressByWorkspaceId: mocked.stateRef.current.progressByWorkspaceId }),
  ),
}));

vi.mock("../../../git/commands/gitCommands", () => ({
  // Full mock (no importOriginal) — importOriginal recurses through workspace ->
  // create-workspace -> git index and leaks the real inspectGitRepository (D10).
  inspectGitRepository: vi.fn(() => Promise.resolve({ isGitRepository: true, currentBranch: "feature/live-branch" })),
  listGitBranches: vi.fn(async () => ({ branches: [] })),
  listGitChanges: vi.fn(),
  getGitAuthorName: vi.fn(),
}));

vi.mock("@renderer/platform/platform", () => ({
  getRendererPlatform: () => mocked.rendererPlatform,
}));

export const renderGitInfo: ComponentProps<typeof NavigatorView>["renderGitInfo"] = (workspace, isLocalCheckout) => (
  <WorkspaceGitInfo workspace={workspace} isPrimaryWorkspace={isLocalCheckout} />
);

export function renderNavigatorView() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <NavigatorView renderGitInfo={renderGitInfo} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** Renders the project list with one non-git local-folder workspace. */
export function renderFolderList() {
  mocked.stateRef.current = {
    projects: [
      {
        id: "repo-1",
        name: "Repo 1",
        workspaces: [{ id: "repo-1-primary", projectId: "repo-1", kind: "primary", localPath: "/tmp/repo-1" }],
        icon: "folder",
        color: "#111111",
      },
    ],
    workspaces: [
      {
        id: "folder-1",
        projectId: "local-folder",
        nodeId: "node-1",
        name: "My Folder",
        sourceBranch: "",
        branch: "",
        localPath: "/tmp/my-folder",
        kind: "folder",
        status: "active",
      },
    ],
    selectedProjectId: "local-folder",
    selectedWorkspaceId: "folder-1",
    displayProjectIds: ["repo-1"],
    lastUsedExternalAppId: undefined,
    pullRequestByWorkspaceId: {},
    currentBranchByWorkspaceId: {},
    setWorkspaceCurrentBranch: mocked.setWorkspaceCurrentBranch,
    changeTotalsByWorkspaceId: {},
    setLastUsedExternalAppId: mocked.setLastUsedExternalAppId,
    agentStatusByWorkspaceId: {},
    unreadToneByWorkspaceId: {},
    progressByWorkspaceId: {},
  };

  renderNavigatorView();
}

export function renderRepoList(
  foldedRepoIds: string[] = [],
  lastUsedExternalAppId?: string,
  selectedWorkspaceId = "workspace-1",
  detectedExternalAppIds: string[] | Error | Promise<string[]> = new Error("unavailable"),
) {
  mocked.closeWorkspace.mockResolvedValue(undefined);
  mocked.deleteProject.mockResolvedValue(undefined);
  mocked.openEntryInExternalApp.mockResolvedValue({ ok: true });
  if (detectedExternalAppIds instanceof Error) {
    mocked.listDetectedExternalAppIds.mockRejectedValue(detectedExternalAppIds);
  } else if (detectedExternalAppIds instanceof Promise) {
    mocked.listDetectedExternalAppIds.mockReturnValue(detectedExternalAppIds);
  } else {
    mocked.listDetectedExternalAppIds.mockResolvedValue(detectedExternalAppIds);
  }
  mocked.stateRef.current = {
    projects: [
      {
        id: "repo-1",
        name: "Repo 1",
        workspaces: [{ id: "repo-1-primary", projectId: "repo-1", kind: "primary", localPath: "/tmp/repo-1" }],
        icon: "folder",
        color: "#111111",
      },
    ],
    workspaces: [
      {
        id: "workspace-1",
        projectId: "repo-1",
        name: "Workspace 1",
        sourceBranch: "main",
        branch: "feature/repo-fold",
        localPath: "/tmp/worktrees/workspace-1",
      },
    ],
    selectedProjectId: "repo-1",
    selectedWorkspaceId,
    displayProjectIds: ["repo-1"],
    lastUsedExternalAppId,
    pullRequestByWorkspaceId: {},
    currentBranchByWorkspaceId: { "workspace-1": "feature/live-branch" },
    setWorkspaceCurrentBranch: mocked.setWorkspaceCurrentBranch,
    changeTotalsByWorkspaceId: {
      "workspace-1": { additions: 12, deletions: 4 },
    },
    setLastUsedExternalAppId: mocked.setLastUsedExternalAppId,
    agentStatusByWorkspaceId: {},
    unreadToneByWorkspaceId: {},
    progressByWorkspaceId: {},
  };

  const queryClient = new QueryClient();
  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <NavigatorView renderGitInfo={renderGitInfo} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

  if (foldedRepoIds.includes("repo-1")) {
    fireEvent.click(screen.getByRole("button", { name: "project.actions.collapse" }));
  }

  return {
    rerender: (ui: React.ReactElement) =>
      rendered.rerender(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>),
  };
}

/** Cleans up after each test of a file. */
export function setupNavigatorTests() {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    mocked.rendererPlatform = "darwin";
    mocked.stateRef.current.progressByWorkspaceId = {};
  });
}

export { mocked };
