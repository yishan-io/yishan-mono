// @vitest-environment jsdom

import { seedPreference } from "@renderer/domains/preferences/preference.testUtils";
import { sessionStore } from "@renderer/domains/session/state/sessionStore";
import { rendererQueryClient } from "@renderer/query/queryClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getProjects, getVisibleProjectIds } from "../../queries/projectLookups";
import { refreshWorkspaceLists as loadWorkspaceSnapshot } from "../../queries/workspaceCache";
import { getWorkspaces } from "../../queries/workspaceLookups";
import { workspacePreference } from "../../queries/workspacePreference";
import { workspaceStore } from "../../state/workspaceStore";
import { createAndSelectProject } from "./createAndSelectProject";

const apiMocks = vi.hoisted(() => ({
  createProject: vi.fn(),
  listOrganizations: vi.fn(),
}));

const rpcMocks = vi.hoisted(() => ({
  filter: vi.fn(),
  listProjects: vi.fn(),
  workspaceAdoptLocalFolders: vi.fn(async (_params?: unknown) => undefined),
  workspaceListLocalFolders: vi.fn(async (_params?: unknown) => []),
}));

vi.mock("@renderer/domains/organization/api/orgApi", () => ({
  listOrganizations: apiMocks.listOrganizations,
}));

vi.mock("@renderer/transport/daemon", () => ({
  daemonClient: {
    subscribeConnectionStatus: vi.fn(() => vi.fn()),
    call: async (method: string, params?: { organizationId?: string; scope?: string; key?: string }) => {
      if (params?.key === "project.filter") return rpcMocks.filter(method, params);
      if (method === "project.listWithWorkspaces") {
        return rpcMocks.listProjects(params);
      }
      if (method === "project.create") return apiMocks.createProject(params);
      if (method === "workspace.listLocalFolders") return rpcMocks.workspaceListLocalFolders(params);
      if (method === "workspace.adoptLocalFolders") return rpcMocks.workspaceAdoptLocalFolders(params);
      return undefined;
    },
  },
}));

const initialSessionStoreState = sessionStore.getState();
const initialWorkspaceState = workspaceStore.getState();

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
  seedPreference(workspacePreference);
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
  sessionStore.setState(initialSessionStoreState, true);
  workspaceStore.setState(initialWorkspaceState, true);
  vi.clearAllMocks();
});

describe("workspaceSnapshotFlow", () => {
  it("does not add a project to display state before its create request resolves", async () => {
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    const pendingProject = createDeferredPromise<{ project: ReturnType<typeof buildCreatedProject> }>();
    apiMocks.createProject.mockReturnValueOnce(pendingProject.promise);

    const creation = createAndSelectProject({
      name: "Created Project",
      taskPrefix: "TEST",
      gitUrl: "https://github.com/test/created-project.git",
    });
    await vi.waitFor(() => expect(apiMocks.createProject).toHaveBeenCalledTimes(1));

    expect(getProjects()).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: "project-created" })]));
    expect(getVisibleProjectIds()).not.toContain("project-created");

    pendingProject.resolve({ project: buildCreatedProject("Created Project") });
    await creation;

    expect(getProjects()).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "project-created", name: "Created Project" })]),
    );
    expect(getVisibleProjectIds()).toContain("project-created");
  });

  it("does not add or activate a successful project after the selected organization changes", async () => {
    const createdProject = createDeferredPromise<{ project: ReturnType<typeof buildCreatedProject> }>();
    sessionStore.setState({ selectedOrganizationId: "org-1" });
    apiMocks.createProject.mockReturnValueOnce(createdProject.promise);

    const creation = createAndSelectProject({
      name: "Remote Repo",
      taskPrefix: "TEST",
      gitUrl: "https://github.com/test/remote-repo.git",
    });
    await vi.waitFor(() => expect(apiMocks.createProject).toHaveBeenCalledTimes(1));

    sessionStore.setState({ selectedOrganizationId: "org-2" });
    createdProject.resolve({ project: buildCreatedProject("Remote Repo") });
    await creation;

    expect(getProjects()).toEqual([]);
    expect(workspaceStore.getState().activeProjectId).not.toBe("project-created");
  });

  it("does not let a snapshot started before project creation remove the created project", async () => {
    sessionStore.setState({
      organizations: [{ id: "org-1", name: "Org 1" }],
      selectedOrganizationId: "org-1",
      loaded: true,
    });
    const pendingSnapshot = createDeferredPromise<Array<Record<string, unknown>>>();
    rpcMocks.listProjects.mockImplementationOnce(() => pendingSnapshot.promise);
    apiMocks.createProject.mockResolvedValueOnce({ project: buildCreatedProject("Created Project") });

    const snapshotLoad = loadWorkspaceSnapshot();
    await vi.waitFor(() => expect(rpcMocks.listProjects).toHaveBeenCalledTimes(1));

    await createAndSelectProject({
      name: "Created Project",
      taskPrefix: "TEST",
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
    apiMocks.createProject.mockResolvedValueOnce({ project: buildCreatedProject("Created Project") });

    const snapshotLoad = loadWorkspaceSnapshot();
    await vi.waitFor(() => expect(rpcMocks.listProjects).toHaveBeenCalledTimes(1));

    await createAndSelectProject({
      name: "Created Project",
      taskPrefix: "TEST",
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

    // The overlapping load was cancelled; the cache keeps the created project.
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
  it("ignores a snapshot if the account switches while projects load", async () => {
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
    pending.resolve([buildSnapshotProject("Stale")]);
    await loading;
    // The other account sees nothing of it: no workspaces and no selection.
    expect(getWorkspaces()).toEqual([]);
    expect(workspaceStore.getState().activeProjectId).toBe("");
  });
});
