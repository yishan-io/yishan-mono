// @vitest-environment jsdom
import { deleteProject, projectStore, updateProjectConfig } from "@renderer/domains/project";
import { sessionStore } from "@renderer/domains/session";
import { workspaceStore } from "@renderer/domains/workspace";
import * as workspaceWarmup from "@renderer/domains/workspace/commands/workspaceWarmupCommand";
import * as workspaceClient from "@renderer/domains/workspace/daemon/daemonWorkspaceClient";
import { rendererQueryClient } from "@renderer/queryClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadWorkspaceSnapshot } from "./workspaceSnapshotFlow";

const mocks = vi.hoisted(() => ({
  projectRpc: vi.fn(),
  request: vi.fn(),
  listProjects: vi.fn(),
  listFolders: vi.fn(),
}));
vi.mock("@renderer/rpc/client", () => ({
  // Project mutations go to the daemon; route them to their own mock so the
  // other daemon calls keep their exact call lists.
  request: (method: string, ...args: unknown[]) =>
    method.startsWith("project.") && method !== "project.listWithWorkspaces"
      ? mocks.projectRpc(method, ...args)
      : mocks.request(method, ...args),
  subscribeConnectionStatus: vi.fn(() => vi.fn()),
}));
vi.mock("@renderer/events/desktopRpcEventBus", () => ({
  subscribeDesktopRpcEvent: vi.fn(() => vi.fn()),
}));

const initialProjectState = projectStore.getState();
const initialWorkspaceState = workspaceStore.getState();
const initialSessionState = sessionStore.getState();
afterEach(() => {
  vi.restoreAllMocks();
  projectStore.setState(initialProjectState, true);
  workspaceStore.setState(initialWorkspaceState, true);
  sessionStore.setState(initialSessionState, true);
  localStorage.clear();
});

function defer<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

function snapshot(localPath = "/old", name = "Stale") {
  return [
    {
      id: "project",
      name,
      organizationId: "org",
      sourceType: "git",
      contextEnabled: false,
      repoKey: "stable",
      localPath,
      workspaces: [
        {
          id: "primary",
          projectId: "project",
          organizationId: "org",
          nodeId: "node",
          kind: "primary",
          status: "active",
          branch: "main",
          localPath,
        },
      ],
    },
  ];
}

beforeEach(() => {
  rendererQueryClient.clear();
  vi.resetAllMocks();
  mocks.listFolders.mockResolvedValue([]);
  mocks.listProjects.mockResolvedValue([]);
  sessionStore.setState({
    selectedOrganizationId: "org",
    daemonId: "node",
    currentUserId: "actor",
    organizations: [{ id: "org", name: "Org" }],
  });
  projectStore.setState({
    projects: [
      {
        id: "project",
        name: "Old",
        organizationId: "org",
        localPath: "/old",
        path: "/old",
        worktreePath: "/worktrees",
        contextEnabled: false,
        taskPrefix: "KEEP",
        repoKey: "stable",
      },
    ],
  });
  workspaceStore.setState({
    workspaces: [
      {
        id: "primary",
        projectId: "project",
        repoId: "project",
        kind: "local",
        nodeId: "node",
        name: "local",
        title: "local",
        branch: "main",
        sourceBranch: "main",
        summaryId: "summary",
        worktreePath: "/old",
        state: "error",
        health: "path-missing",
      },
    ],
  });
  mocks.projectRpc.mockResolvedValue({ name: "Saved", contextEnabled: false });
  mocks.request.mockImplementation(async (method: string) => {
    if (method === "git.inspectPath") return { isGitRepository: true, repositoryRoot: "/new" };
    if (method === "workspace.openProject") return { opened: ["primary"], skipped: [], errors: [] };
    if (method === "preferences.get")
      return { found: true, value: { isInitialized: true, displayProjectIds: ["project"] } };
    if (method === "project.listWithWorkspaces") return mocks.listProjects();
    if (method === "workspace.listLocalFolders") return mocks.listFolders();
    return {};
  });
});

const savePath = () => updateProjectConfig("project", { name: "Saved", localPath: "/new" });
const expectSavedPath = () => {
  expect(projectStore.getState().projects[0]).toMatchObject({ name: "Saved", localPath: "/new" });
  expect(workspaceStore.getState().workspaces[0]?.worktreePath).toBe("/new");
};
const expectNoOldWarmup = () => {
  expect(mocks.request).not.toHaveBeenCalledWith("workspace.openProject", {
    workspaces: expect.arrayContaining([expect.objectContaining({ worktreePath: "/old" })]),
  });
};

describe("project mutation snapshot fence", () => {
  it("rejects a list started before path save, then accepts a fresh authoritative load", async () => {
    const pending = defer<ReturnType<typeof snapshot>>();
    mocks.listProjects.mockReturnValueOnce(pending.promise);
    const loading = loadWorkspaceSnapshot();
    await vi.waitFor(() => expect(mocks.listProjects).toHaveBeenCalledTimes(1));
    await savePath();
    pending.resolve(snapshot());
    await loading;
    expectSavedPath();
    expectNoOldWarmup();
    mocks.listProjects.mockResolvedValueOnce(snapshot("/authoritative", "Fresh"));
    await loadWorkspaceSnapshot();
    expect(projectStore.getState().projects[0]?.name).toBe("Fresh");
    expect(workspaceStore.getState().workspaces[0]?.worktreePath).toBe("/authoritative");
  });

  it("does not resurrect a deleted project from a delayed list", async () => {
    const pending = defer<ReturnType<typeof snapshot>>();
    mocks.listProjects.mockReturnValueOnce(pending.promise);
    const loading = loadWorkspaceSnapshot();
    await vi.waitFor(() => expect(mocks.listProjects).toHaveBeenCalledTimes(1));
    await deleteProject("project");
    pending.resolve(snapshot());
    await loading;
    expect(projectStore.getState().projects).toEqual([]);
    expectNoOldWarmup();
    await loadWorkspaceSnapshot();
    expect(projectStore.getState().projects).toEqual([]);
    expect(workspaceStore.getState().workspaces).toEqual([]);
  });

  it("skips snapshots started during an in-flight mutation", async () => {
    const pendingSave = defer<{ name: string; contextEnabled: boolean }>();
    mocks.projectRpc.mockReturnValueOnce(pendingSave.promise);
    const saving = savePath();
    await vi.waitFor(() => expect(mocks.projectRpc).toHaveBeenCalledTimes(1));
    mocks.listProjects.mockResolvedValueOnce(snapshot());
    await loadWorkspaceSnapshot();
    expect(mocks.listProjects).not.toHaveBeenCalled();
    pendingSave.resolve({ name: "Saved", contextEnabled: false });
    await saving;
    expectSavedPath();
    expectNoOldWarmup();
  });

  it("stops post-await folder writes after a path save", async () => {
    const pendingFolders = defer<[]>();
    mocks.listProjects.mockResolvedValueOnce(snapshot());
    mocks.listFolders.mockReturnValueOnce(pendingFolders.promise);
    const loading = loadWorkspaceSnapshot();
    await vi.waitFor(() => expect(mocks.listFolders).toHaveBeenCalledTimes(1));
    await savePath();
    const loadFolders = vi.spyOn(workspaceStore.getState(), "loadLocalFolders");
    pendingFolders.resolve([]);
    await loading;
    expectSavedPath();
    expect(loadFolders).not.toHaveBeenCalled();
    loadFolders.mockRestore();
    expectNoOldWarmup();
  });

  it.each(["save", "delete"])("releases the guard after %s failure", async (operation) => {
    mocks.projectRpc.mockRejectedValueOnce(new Error("offline"));
    await expect(operation === "save" ? savePath() : deleteProject("project")).rejects.toThrow("offline");
    mocks.listProjects.mockResolvedValueOnce(snapshot("/recovered", "Recovered"));
    await loadWorkspaceSnapshot();
    expect(projectStore.getState().projects[0]?.name).toBe("Recovered");
    expect(workspaceStore.getState().workspaces[0]?.worktreePath).toBe("/recovered");
  });
});
