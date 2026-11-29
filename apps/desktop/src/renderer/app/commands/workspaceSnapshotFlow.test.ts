// @vitest-environment jsdom

import { getProjects, getVisibleProjectIds } from "@renderer/domains/project";
import { workbenchNavigationStore } from "@renderer/domains/workbench";
import { getWorkspaces, workspaceSettingsStore, workspaceStore } from "@renderer/domains/workspace";
import { rendererQueryClient } from "@renderer/queryClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createProject } from "../../domains/project/commands/projectCommands";
import { projectStore } from "../../domains/project/state/projectStore";
import { sessionStore } from "../../domains/session/state/sessionStore";
import { loadWorkspaceSnapshot } from "./workspaceSnapshotFlow";

const apiMocks = vi.hoisted(() => ({
  createProject: vi.fn(),
  listOrganizations: vi.fn(),
}));

const rpcMocks = vi.hoisted(() => ({
  filter: vi.fn(),
  listProjects: vi.fn(),
  workspaceImportLocalPath: vi.fn(),
  workspaceAdoptLocalFolders: vi.fn(async () => undefined),
  workspaceListLocalFolders: vi.fn(async () => []),
  workspaceOpenProject: vi.fn(async () => ({ opened: [], skipped: [], errors: [] })),
  workspaceSyncContextLink: vi.fn(async () => ({ updated: [], skipped: [], errors: {} })),
}));

vi.mock("@renderer/domains/organization/api/orgApi", () => ({
  listOrganizations: apiMocks.listOrganizations,
}));

vi.mock("@renderer/rpc/client", () => ({
  subscribeConnectionStatus: vi.fn(() => vi.fn()),
  request: async (method: string, params?: { organizationId?: string; scope?: string; key?: string }) => {
    if (params?.key === "project.filter") return rpcMocks.filter(method, params);
    if (method === "project.listWithWorkspaces") {
      return rpcMocks.listProjects(params);
    }
    return undefined;
  },
}));

vi.mock("@renderer/events/desktopRpcEventBus", () => ({
  subscribeDesktopRpcEvent: vi.fn(() => vi.fn()),
}));

vi.mock("@renderer/domains/project/daemon/projectDaemonClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/domains/project/daemon/projectDaemonClient")>()),
  createProject: apiMocks.createProject,
}));

vi.mock("@renderer/domains/workspace/daemon/daemonWorkspaceClient", () => ({
  getWorkspaceRpc: () =>
    Promise.resolve({
      importLocalPath: rpcMocks.workspaceImportLocalPath,
      listLocalFolders: rpcMocks.workspaceListLocalFolders,
      adoptLocalFolders: rpcMocks.workspaceAdoptLocalFolders,
      openProject: rpcMocks.workspaceOpenProject,
      syncContextLink: rpcMocks.workspaceSyncContextLink,
    }),
  subscribeDaemonConnectionStatus: vi.fn(() => vi.fn()),
}));

const initialProjectStoreState = projectStore.getState();
const initialSessionStoreState = sessionStore.getState();
const initialWorkbenchNavigationStoreState = workbenchNavigationStore.getState();
const initialWorkspaceSettingsStoreState = workspaceSettingsStore.getState();
const initialWorkspaceStoreState = workspaceStore.getState();

function createDeferredPromise<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });

  return { promise, resolve };
}

function buildCreatedProject(name: string) {
  return {
    id: "project-created",
    name,
    sourceType: "git" as const,
    repoProvider: "github",
    repoUrl: "https://github.com/test/created-project.git",
    repoKey: "created-project",
    contextEnabled: true,
    workspaces: [],
  };
}

function buildSnapshotProject(name: string) {
  return {
    ...buildCreatedProject(name),
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
  };
}

beforeEach(() => {
  rendererQueryClient.clear();
  const filters = new Map<string, { found: true; value: { isInitialized: boolean; displayProjectIds?: string[] } }>();
  rpcMocks.filter.mockReset().mockImplementation(
    (
      method: string,
      params: {
        scope: string;
        value: { isInitialized: boolean; displayProjectIds?: string[] };
        initializeOnly?: boolean;
      },
    ) => {
      if (method === "preferences.get") return filters.get(params.scope) ?? { found: false };
      if (params.initializeOnly && filters.has(params.scope)) return filters.get(params.scope);
      const saved = { found: true as const, value: params.value };
      filters.set(params.scope, saved);
      return saved;
    },
  );
});

afterEach(() => {
  localStorage.clear();
  projectStore.setState(initialProjectStoreState, true);
  sessionStore.setState(initialSessionStoreState, true);
  workbenchNavigationStore.setState(initialWorkbenchNavigationStoreState, true);
  workspaceSettingsStore.setState(initialWorkspaceSettingsStoreState, true);
  workspaceStore.setState(initialWorkspaceStoreState, true);
  vi.clearAllMocks();
});

describe("workspaceSnapshotFlow", () => {
  it("does not add a project to display state before its create request resolves", async () => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    const pendingProject = createDeferredPromise<ReturnType<typeof buildCreatedProject>>();
    apiMocks.createProject.mockReturnValueOnce(pendingProject.promise);

    const creation = createProject({
      name: "Created Project",
      taskPrefix: "TEST",
      sourceTypeHint: "git",
      gitUrl: "https://github.com/test/created-project.git",
    });
    await vi.waitFor(() => expect(apiMocks.createProject).toHaveBeenCalledTimes(1));

    expect(getProjects()).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: "project-created" })]));
    expect(getVisibleProjectIds()).not.toContain("project-created");

    // The reload after the create returns the new project.
    rpcMocks.listProjects.mockResolvedValue([buildCreatedProject("Created Project")]);
    pendingProject.resolve(buildCreatedProject("Created Project"));
    await creation;

    expect(getProjects()).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "project-created", name: "Created Project" })]),
    );
    expect(getVisibleProjectIds()).toContain("project-created");
  });

  it("does not add or activate a successful project after the selected organization changes", async () => {
    const createdProject = createDeferredPromise<{
      id: string;
      name: string;
      sourceType: "git";
      repoProvider: null;
      repoUrl: string;
      repoKey: string;
      contextEnabled: boolean;
      workspaces: [];
    }>();
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    apiMocks.createProject.mockReturnValueOnce(createdProject.promise);

    const creation = createProject({
      name: "Remote Repo",
      taskPrefix: "TEST",
      sourceTypeHint: "git",
      gitUrl: "https://github.com/test/remote-repo.git",
    });
    await vi.waitFor(() => expect(apiMocks.createProject).toHaveBeenCalledTimes(1));

    sessionStore.setState({ selectedOrganizationId: "org-2" });
    createdProject.resolve({
      id: "project-1",
      name: "Remote Repo",
      sourceType: "git",
      repoProvider: null,
      repoUrl: "https://github.com/test/remote-repo.git",
      repoKey: "remote-repo",
      contextEnabled: true,
      workspaces: [],
    });
    await creation;

    expect(rpcMocks.listProjects).not.toHaveBeenCalled();
    expect(workbenchNavigationStore.getState().activeProjectId).not.toBe("project-1");
  });

  it("does not let a snapshot started before project creation remove the created project", async () => {
    sessionStore.setState({
      organizations: [{ id: "org-1", name: "Org 1" }],
      selectedOrganizationId: "org-1",
      loaded: true,
    });
    const pendingSnapshot = createDeferredPromise<Array<Record<string, unknown>>>();
    rpcMocks.listProjects.mockImplementationOnce(() => pendingSnapshot.promise);
    apiMocks.createProject.mockResolvedValueOnce(buildCreatedProject("Created Project"));

    const snapshotLoad = loadWorkspaceSnapshot();
    await vi.waitFor(() => expect(rpcMocks.listProjects).toHaveBeenCalledTimes(1));
    // The reload after the create cancels that request and returns the new project.
    rpcMocks.listProjects.mockResolvedValue([buildCreatedProject("Created Project")]);

    await createProject({
      name: "Created Project",
      taskPrefix: "TEST",
      sourceTypeHint: "git",
      gitUrl: "https://github.com/test/created-project.git",
    });

    pendingSnapshot.resolve([]);
    await snapshotLoad;

    expect(getProjects()).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "project-created", name: "Created Project" })]),
    );
    expect(getVisibleProjectIds()).toContain("project-created");
  });

  it("drops a snapshot that overlaps a project create and applies the next one", async () => {
    sessionStore.setState({
      organizations: [{ id: "org-1", name: "Org 1" }],
      selectedOrganizationId: "org-1",
      loaded: true,
    });
    const pendingSnapshot = createDeferredPromise<Array<Record<string, unknown>>>();
    rpcMocks.listProjects.mockImplementationOnce(() => pendingSnapshot.promise);
    apiMocks.createProject.mockResolvedValueOnce(buildCreatedProject("Created Project"));

    const snapshotLoad = loadWorkspaceSnapshot();
    await vi.waitFor(() => expect(rpcMocks.listProjects).toHaveBeenCalledTimes(1));
    // The reload after the create cancels that request and returns the new project.
    rpcMocks.listProjects.mockResolvedValue([buildCreatedProject("Created Project")]);

    await createProject({
      name: "Created Project",
      taskPrefix: "TEST",
      sourceTypeHint: "git",
      gitUrl: "https://github.com/test/created-project.git",
    });

    pendingSnapshot.resolve([
      {
        ...buildSnapshotProject("Created Project From Snapshot"),
        workspaces: [
          {
            id: "workspace-created",
            organizationId: "org-1",
            projectId: "project-created",
            userId: "user-1",
            nodeId: "node-1",
            kind: "primary",
            status: "active",
            branch: "main",
            sourceBranch: "main",
            localPath: "/tmp/created-project",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-02T00:00:00.000Z",
          },
        ],
      },
    ]);
    await snapshotLoad;

    // The overlapping load was cancelled; the cache keeps the reload's result.
    expect(getProjects()).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "project-created", name: "Created Project" })]),
    );

    rpcMocks.listProjects.mockResolvedValueOnce([
      {
        ...buildSnapshotProject("Created Project From Snapshot"),
        workspaces: [
          {
            id: "workspace-created",
            organizationId: "org-1",
            projectId: "project-created",
            userId: "user-1",
            nodeId: "node-1",
            kind: "primary",
            status: "active",
            branch: "main",
            sourceBranch: "main",
            localPath: "/tmp/created-project",
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-02T00:00:00.000Z",
          },
        ],
      },
    ]);
    await loadWorkspaceSnapshot();
    expect(getProjects()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "project-created", name: "Created Project From Snapshot" }),
      ]),
    );
    expect(getWorkspaces()).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "workspace-created", projectId: "project-created" })]),
    );
  });
});

describe("workspaceSnapshotFlow scope", () => {
  it("ignores a snapshot if the account switches away and back while projects load", async () => {
    const account = (id: string) => ({ currentUser: { id } as never, currentUserId: id });
    sessionStore.setState({
      selectedOrganizationId: "org-1",
      ...account("account-1"),
      organizations: [{ id: "org-1", name: "Org 1" }],
    });
    const pending = createDeferredPromise<ReturnType<typeof buildSnapshotProject>[]>();
    rpcMocks.listProjects.mockReturnValueOnce(pending.promise);
    const loading = loadWorkspaceSnapshot();
    await vi.waitFor(() => expect(rpcMocks.listProjects).toHaveBeenCalledTimes(1));
    sessionStore.setState(account("account-2"));
    sessionStore.setState(account("account-1"));
    pending.resolve([buildSnapshotProject("Stale")]);
    await loading;
    // Nothing is applied: no workspaces and no selection from the stale load.
    expect(getWorkspaces()).toEqual([]);
    expect(workbenchNavigationStore.getState().activeProjectId).toBe("");
  });
});
