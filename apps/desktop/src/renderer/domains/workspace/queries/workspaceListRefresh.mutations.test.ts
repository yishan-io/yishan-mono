import { sessionStore } from "@renderer/domains/session";
import * as workspaceWarmup from "@renderer/domains/workspace/commands/workspaceWarmupCommand";
import * as workspaceClient from "@renderer/domains/workspace/daemon/daemonWorkspaceClient";
import { seedProjects } from "@renderer/domains/workspace/state/projectStore.testUtils";
import { seedWorkspaces } from "@renderer/domains/workspace/state/workspaceStore.testUtils";
import { rendererQueryClient } from "@renderer/queryClient";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// @vitest-environment jsdom
import { deleteProject, updateProjectConfig } from "../commands/projectCommands";
import { projectPath } from "../projectRules";
import { getProjects } from "../state/projectLookups";
import { projectStore } from "../state/projectStore";
import { getWorkspaces } from "../state/workspaceLookups";
import { refreshWorkspaceLists as loadWorkspaceSnapshot } from "./workspaceListRefresh";

const mocks = vi.hoisted(() => ({
  projectRpc: vi.fn(),
  request: vi.fn(),
  listProjects: vi.fn(),
  listFolders: vi.fn(),
}));
vi.mock("@renderer/rpc/client", async () =>
  (await import("@renderer/rpc/clientMock.testUtils")).withTypedCall({
    // Project mutations go to the daemon; route them to their own mock so the
    // other daemon calls keep their exact call lists.
    request: (method: string, ...args: unknown[]) =>
      method.startsWith("project.") && method !== "project.listWithWorkspaces"
        ? mocks.projectRpc(method, ...args)
        : mocks.request(method, ...args),
    subscribeConnectionStatus: vi.fn(() => vi.fn()),
  }),
);
const initialProjectState = projectStore.getState();
const initialSessionState = sessionStore.getState();
afterEach(() => {
  vi.restoreAllMocks();
  projectStore.setState(initialProjectState, true);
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

  seedProjects([
    {
      id: "project",
      name: "Old",
      organizationId: "org",
      localPath: "/old",
      contextEnabled: false,
      taskPrefix: "KEEP",
      repoKey: "stable",
    },
  ]);
  seedWorkspaces([
    {
      id: "primary",
      projectId: "project",
      kind: "primary",
      nodeId: "node",
      name: "local",
      branch: "main",
      sourceBranch: "main",
      localPath: "/old",
      state: "error",
      health: "path-missing",
    },
  ]);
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
  expect(getProjects()[0]).toMatchObject({ name: "Saved" });
  expect(projectPath(getProjects()[0] ?? { workspaces: [] })).toBe("/new");
  expect(getWorkspaces()[0]?.localPath).toBe("/new");
};

const expectNoOldWarmup = () => {
  expect(mocks.request).not.toHaveBeenCalledWith("workspace.openProject", {
    workspaces: expect.arrayContaining([expect.objectContaining({ localPath: "/old" })]),
  });
};

describe("project writes and snapshot loads", () => {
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
    expect(getProjects()[0]?.name).toBe("Fresh");
    expect(getWorkspaces()[0]?.localPath).toBe("/authoritative");
  });

  it("does not resurrect a deleted project from a delayed list", async () => {
    const pending = defer<ReturnType<typeof snapshot>>();
    mocks.listProjects.mockReturnValueOnce(pending.promise);
    const loading = loadWorkspaceSnapshot();
    await vi.waitFor(() => expect(mocks.listProjects).toHaveBeenCalledTimes(1));
    await deleteProject("project");
    pending.resolve(snapshot());
    await loading;
    expect(getProjects()).toEqual([]);
    expectNoOldWarmup();
    await loadWorkspaceSnapshot();
    expect(getProjects()).toEqual([]);
    expect(getWorkspaces()).toEqual([]);
  });

  it("keeps a save that finishes after a snapshot loaded during it", async () => {
    const pendingSave = defer<{ name: string; contextEnabled: boolean }>();
    mocks.projectRpc.mockReturnValueOnce(pendingSave.promise);
    const saving = savePath();
    await vi.waitFor(() => expect(mocks.projectRpc).toHaveBeenCalledTimes(1));
    mocks.listProjects.mockResolvedValueOnce(snapshot());
    await loadWorkspaceSnapshot();
    pendingSave.resolve({ name: "Saved", contextEnabled: false });
    await saving;
    expectSavedPath();
    expectNoOldWarmup();
  });

  it("keeps the saved path when a folder load finishes after a path save", async () => {
    const pendingFolders = defer<[]>();
    mocks.listProjects.mockResolvedValueOnce(snapshot());
    mocks.listFolders.mockReturnValueOnce(pendingFolders.promise);
    const loading = loadWorkspaceSnapshot();
    await vi.waitFor(() => expect(mocks.listFolders).toHaveBeenCalledTimes(1));
    await savePath();
    pendingFolders.resolve([]);
    await loading;
    expectSavedPath();
    expectNoOldWarmup();
  });

  it.each(["save", "delete"])("releases the guard after %s failure", async (operation) => {
    mocks.projectRpc.mockRejectedValueOnce(new Error("offline"));
    await expect(operation === "save" ? savePath() : deleteProject("project")).rejects.toThrow("offline");
    mocks.listProjects.mockResolvedValueOnce(snapshot("/recovered", "Recovered"));
    await loadWorkspaceSnapshot();
    expect(getProjects()[0]?.name).toBe("Recovered");
    expect(getWorkspaces()[0]?.localPath).toBe("/recovered");
  });
});
