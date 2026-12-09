// @vitest-environment jsdom

import { WorkspaceGitInfo } from "@renderer/domains/git/features/workspace-git-info/WorkspaceGitInfo";
import { externalAppPreference } from "@renderer/domains/preferences";
import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { rendererQueryClient } from "@renderer/query/queryClient";
import type { ExternalAppId } from "@shared/external-apps/externalApps";
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ProjectWithWorkspaces, WorkspaceRecord } from "@yishan-io/core/daemon/generated";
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
  kind?: "worktree" | "primary";
  status?: "active" | "closed" | "provisioning";
};

const mocked = vi.hoisted(() => {
  const closeWorkspace = vi.fn();
  const deleteProject = vi.fn();
  const upgradeProjectToGit = vi.fn();
  const activateProject = vi.fn();
  const activateWorkspace = vi.fn();
  const openEntryInExternalApp = vi.fn();
  const listDetectedExternalAppIds = vi.fn();
  const reorderWorkspace = vi.fn();
  const moveProject = vi.fn();
  const inspectGit = vi.fn(async (_params: unknown) => ({ currentBranch: "feature/live-branch" }));
  let rendererPlatform = "darwin";

  const stateRef: {
    current: {
      projects: Array<{
        id: string;
        name: string;
        sourceType?: "git" | "git-local" | "folder";
        workspaces: MockWorkspace[];
        icon: string;
        color?: string;
      }>;
      workspaces: MockWorkspace[];
      selectedProjectId: string;
      selectedWorkspaceId: string;
      displayProjectIds: string[];
      agentStatusByWorkspaceId: Record<string, "running" | "waiting_input">;
      unreadToneByWorkspaceId: Record<string, "success" | "error">;
      createStepsByWorkspaceId: Record<string, unknown[]>;
    };
  } = {
    current: {
      projects: [],
      workspaces: [],
      selectedProjectId: "",
      selectedWorkspaceId: "",
      displayProjectIds: [],
      agentStatusByWorkspaceId: {},
      unreadToneByWorkspaceId: {},
      createStepsByWorkspaceId: {},
    },
  };

  const workspaceStore = Object.assign(
    vi.fn((selector: (state: typeof stateRef.current) => unknown) => selector(stateRef.current)),
    { getState: () => stateRef.current },
  );

  return {
    closeWorkspace,
    deleteProject,
    upgradeProjectToGit,
    activateProject,
    activateWorkspace,
    openEntryInExternalApp,
    listDetectedExternalAppIds,
    get rendererPlatform() {
      return rendererPlatform;
    },
    set rendererPlatform(value: string) {
      rendererPlatform = value;
    },
    stateRef,
    reorderWorkspace,
    moveProject,
    inspectGit,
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
    call: vi.fn(async (method: string, params: unknown) => {
      if (method === "git.inspect") return mocked.inspectGit(params);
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

vi.mock("../create-workspace/CreateWorkspaceDialog", () => ({
  CreateWorkspaceDialog: () => <div data-testid="create-workspace-dialog" />,
}));

vi.mock("../rename-workspace/RenameWorkspaceDialog", () => ({
  RenameWorkspaceDialog: () => <div data-testid="rename-workspace-dialog" />,
}));

vi.mock("../delete-workspace/closeAndSelectNext", () => ({
  closeAndSelectNext: mocked.closeWorkspace,
}));

vi.mock("../../mutations/projectMutations", () => ({
  deleteProject: mocked.deleteProject,
  moveProject: mocked.moveProject,
  upgradeProjectToGit: mocked.upgradeProjectToGit,
  updateProjectConfig: vi.fn(),
}));

vi.mock("@renderer/ui/project/projectIcons", () => ({
  renderProjectIcon: () => "R",
  PROJECT_ICON_OPTION_GROUPS: [],
}));
vi.mock("../../queries/projectLookups", async () =>
  (await import("../../queries/lookupsMock.testUtils")).createProjectLookupsMock(
    () => mocked.stateRef.current.projects as unknown as ProjectWithWorkspaces[],
    () => mocked.stateRef.current.displayProjectIds,
  ),
);

vi.mock("../../queries/workspaceLookups", async () =>
  (await import("../../queries/lookupsMock.testUtils")).createWorkspaceLookupsMock(
    () => mocked.stateRef.current.workspaces as unknown as WorkspaceRecord[],
  ),
);

vi.mock("../../mutations/workspaceMutations", () => ({ reorderWorkspace: mocked.reorderWorkspace }));

vi.mock("../project-config/ProjectConfigDialog", () => ({
  ProjectConfigDialog: () => <div data-testid="repo-config-dialog" />,
}));

vi.mock("@renderer/domains/workspace/state/workspaceStore", async (importOriginal) => {
  const navState = () => ({
    ...mocked.stateRef.current,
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
  return {
    ...(await importOriginal<typeof import("@renderer/domains/workspace/state/workspaceStore")>()),
    workspaceStore: navStore,
  };
});

vi.mock("../../../session/state/sessionStore", () => ({
  sessionStore: Object.assign(
    vi.fn((selector: (state: { daemonId: string }) => unknown) => selector({ daemonId: "daemon-1" })),
    { getState: () => ({ daemonId: "daemon-1" }) },
  ),
}));

vi.mock("@renderer/platform/platform", () => ({
  getRendererPlatform: () => mocked.rendererPlatform,
}));

export const renderGitInfo: ComponentProps<typeof NavigatorView>["renderGitInfo"] = (workspace) => (
  <WorkspaceGitInfo workspace={workspace} />
);

export function renderNavigatorView() {
  const queryClient = rendererQueryClient;
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <NavigatorView
          renderGitInfo={renderGitInfo}
          renderGitStatus={(workspaceId) => <span>{`totals of ${workspaceId}`}</span>}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** Renders a git project and a folder project "Notes", whose one workspace is selected; optionally with a chosen look. */
export function renderFolderProject(look: { icon?: string; color?: string } = {}) {
  const notesPrimary: MockWorkspace = {
    id: "notes-primary",
    projectId: "notes",
    nodeId: "node-1",
    name: "Notes",
    localPath: "/tmp/notes",
    kind: "primary",
    status: "active",
  };
  mocked.stateRef.current = {
    projects: [
      {
        id: "repo-1",
        name: "Repo 1",
        workspaces: [{ id: "repo-1-primary", projectId: "repo-1", kind: "primary", localPath: "/tmp/repo-1" }],
        icon: "folder",
        color: "#111111",
      },
      { id: "notes", name: "Notes", sourceType: "folder", workspaces: [notesPrimary], icon: "book", ...look },
    ],
    workspaces: [notesPrimary],
    selectedProjectId: "notes",
    selectedWorkspaceId: "notes-primary",
    displayProjectIds: ["repo-1", "notes"],
    agentStatusByWorkspaceId: {},
    unreadToneByWorkspaceId: {},
    createStepsByWorkspaceId: {},
  };

  renderNavigatorView();
}

export function renderRepoList(
  foldedRepoIds: string[] = [],
  lastUsedExternalAppId?: ExternalAppId,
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
    agentStatusByWorkspaceId: {},
    unreadToneByWorkspaceId: {},
    createStepsByWorkspaceId: {},
  };

  seedPreference(externalAppPreference, { lastUsedId: lastUsedExternalAppId });
  const queryClient = rendererQueryClient;
  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <NavigatorView
          renderGitInfo={renderGitInfo}
          renderGitStatus={(workspaceId) => <span>{`totals of ${workspaceId}`}</span>}
        />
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
    mocked.stateRef.current.createStepsByWorkspaceId = {};
  });
}

export { mocked };
